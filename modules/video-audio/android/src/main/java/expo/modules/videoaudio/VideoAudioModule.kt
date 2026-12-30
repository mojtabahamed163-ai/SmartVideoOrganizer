package expo.modules.videoaudio

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.Normalizer
import java.util.concurrent.ConcurrentHashMap
import java.util.UUID
import java.util.zip.ZipInputStream
import kotlin.math.floor
import kotlin.math.max

class VideoAudioModule : Module() {
  private data class ModelSpec(val name: String, val url: String, val expectedBytes: Long)
  private data class DownloadState(@Volatile var bytes: Long = 0, @Volatile var total: Long = 0)

  private val specs = mapOf(
    "arabic" to ModelSpec("vosk-model-ar-mgb2-0.4", "https://alphacephei.com/vosk/models/vosk-model-ar-mgb2-0.4.zip", 333_241_610L),
    "english" to ModelSpec("vosk-model-small-en-us-0.15", "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip", 41_205_931L),
  )
  private val downloadStates = ConcurrentHashMap<String, DownloadState>()
  private val activeDownloads = ConcurrentHashMap.newKeySet<String>()
  private val modelLocks = ConcurrentHashMap<String, Any>()

  override fun definition() = ModuleDefinition {
    Name("VideoAudio")

    AsyncFunction("getModelStatus") {
      mapOf(
        "arabic" to (modelDirectory("arabic")?.let(::isUsableModel) ?: false),
        "english" to (modelDirectory("english")?.let(::isUsableModel) ?: false),
      )
    }

    AsyncFunction("getDownloadProgress") { language: String ->
      if (language !in specs) throw IllegalArgumentException("لغة النموذج غير مدعومة.")
      val state = downloadStates[language]
      mapOf(
        "downloading" to activeDownloads.contains(language),
        "bytesDownloaded" to (state?.bytes ?: 0L),
        "totalBytes" to (state?.total ?: specs.getValue(language).expectedBytes),
      )
    }

    AsyncFunction("downloadModel") { language: String, promise: Promise ->
      if (language !in specs) {
        promise.reject("E_MODEL_LANGUAGE", "لغة النموذج غير مدعومة.", null)
      } else if (!activeDownloads.add(language)) {
        promise.reject("E_MODEL_BUSY", "تنزيل هذا النموذج جارٍ بالفعل.", null)
      } else {
        Thread({
          try {
            val installed = installModel(language)
            promise.resolve(mapOf("installed" to installed))
          } catch (error: Exception) {
            promise.reject("E_MODEL_DOWNLOAD", error.message ?: "تعذر تنزيل النموذج أو تثبيته.", error)
          } finally {
            activeDownloads.remove(language)
          }
        }, "vosk-model-download-$language").start()
      }
    }

    AsyncFunction("transcribeVideo") { videoUri: String, languagesJson: String, maxSeconds: Double ->
      transcribeVideo(videoUri, languagesJson, maxSeconds)
    }

    AsyncFunction("getCachedAnalysis") { videoId: String, fileSizeBytes: Double, modifiedTimeMs: Double, modelFingerprint: String ->
      require(videoId.isNotBlank() && fileSizeBytes >= 0 && modifiedTimeMs >= 0) { "توقيع ملف الفيديو غير صالح." }
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      val row = AnalysisDatabase.get(context).analysisDao().find(videoId, fileSizeBytes.toLong(), modifiedTimeMs.toLong(), modelFingerprint)
      row?.let {
        mapOf(
          "videoId" to it.videoId,
          "fileSizeBytes" to it.fileSizeBytes.toDouble(),
          "modifiedTimeMs" to it.modifiedTimeMs.toDouble(),
          "modelFingerprint" to it.modelFingerprint,
          "speechText" to it.speechText,
          "extractedText" to it.extractedText,
          "category" to it.category,
          "confidence" to it.confidence,
          "reason" to it.reason,
          "frameSimilarity" to it.frameSimilarity,
          "analyzedAtMs" to it.analyzedAtMs.toDouble(),
        )
      }
    }

    AsyncFunction("getBatchCandidates") {
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      AnalysisDatabase.get(context).analysisDao().getBatchCandidates().map {
        mapOf("videoId" to it.videoId, "category" to it.category, "confidence" to it.confidence)
      }
    }

    AsyncFunction("getLearningDecisions") {
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      AnalysisDatabase.get(context).analysisDao().getLearningDecisions().map { decision ->
        val keywords = JSONArray(decision.keywordsJson)
        mapOf(
          "ruleId" to decision.ruleId,
          "keywords" to (0 until keywords.length()).map { keywords.getString(it) },
          "targetType" to decision.targetType,
          "targetName" to decision.targetName,
          "createdAtMs" to decision.createdAtMs.toDouble(),
        )
      }
    }

    AsyncFunction("saveLearningDecision") { decisionJson: String ->
      val decision = JSONObject(decisionJson)
      val targetType = decision.getString("targetType")
      val targetName = decision.optString("targetName", "")
      val keywordsJson = decision.getJSONArray("keywords")
      val keywords = (0 until keywordsJson.length()).map { keywordsJson.getString(it) }.distinct()
      require(targetType in setOf("folder", "ignore")) { "نوع قرار التعلم غير مدعوم." }
      require(keywords.size in 2..8 && keywords.all { isSafeLearningKeyword(it) }) { "كلمات قرار التعلم غير صالحة." }
      if (targetType == "folder") {
        require(isSafeManualFolderName(targetName)) { "اسم مجلد التعلم غير آمن." }
      } else {
        require(targetName.isEmpty()) { "قرار التجاهل لا يقبل اسم وجهة." }
      }
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      AnalysisDatabase.get(context).analysisDao().saveLearningDecision(
        LearningDecision(UUID.randomUUID().toString(), JSONArray(keywords).toString(), targetType, targetName, System.currentTimeMillis())
      )
      true
    }

    AsyncFunction("setBatchState") { videoIdsJson: String, state: String ->
      require(state in setOf("waiting", "ready", "moved", "ignored", "stale")) { "حالة الدفعة غير مدعومة." }
      val ids = JSONArray(videoIdsJson).let { array -> (0 until array.length()).map { array.getString(it) }.filter { it.isNotBlank() }.distinct() }
      if (ids.isNotEmpty()) {
        val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
        AnalysisDatabase.get(context).analysisDao().updateBatchState(ids, state)
      }
      true
    }

    AsyncFunction("saveCachedAnalysis") { recordJson: String ->
      val record = JSONObject(recordJson)
      val videoId = record.getString("videoId")
      val fileSizeBytes = record.getDouble("fileSizeBytes")
      val modifiedTimeMs = record.getDouble("modifiedTimeMs")
      val modelFingerprint = record.getString("modelFingerprint")
      val speechText = record.optString("speechText", "")
      val extractedText = record.optString("extractedText", "")
      val category = record.optString("category", "")
      val confidence = record.optDouble("confidence", 0.0)
      val reason = record.optString("reason", "")
      val frameSimilarity = record.optDouble("frameSimilarity", 0.0)
      require(videoId.isNotBlank() && fileSizeBytes >= 0 && modifiedTimeMs >= 0) { "توقيع ملف الفيديو غير صالح." }
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      val batchState = if (category.isNotBlank() && confidence >= 0.6) "waiting" else "ignored"
      AnalysisDatabase.get(context).analysisDao().save(
        AnalysisRecord(videoId, fileSizeBytes.toLong(), modifiedTimeMs.toLong(), modelFingerprint,
          speechText, extractedText, category, confidence, reason, frameSimilarity, System.currentTimeMillis(), batchState)
      )
      true
    }

    AsyncFunction("deleteCachedAnalysis") { videoId: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
      AnalysisDatabase.get(context).analysisDao().delete(videoId)
      true
    }
  }

  private fun modelDirectory(language: String): File? {
    val spec = specs[language] ?: return null
    val context = appContext.reactContext ?: return null
    return File(File(context.filesDir, "speech-models"), spec.name)
  }

  private fun isSafeManualFolderName(value: String): Boolean {
    val codePoints = value.codePointCount(0, value.length)
    return codePoints in 1..48 &&
      value == value.trim() &&
      Normalizer.normalize(value, Normalizer.Form.NFC) == value &&
      Regex("^[\\p{L}\\p{N} _()\\-]+$").matches(value)
  }

  private fun isSafeLearningKeyword(value: String): Boolean {
    val codePoints = value.codePointCount(0, value.length)
    return codePoints in 3..32 &&
      value == value.lowercase() &&
      Regex("^[\\p{L}\\p{N}]+$").matches(value)
  }

  private fun isUsableModel(directory: File): Boolean =
    File(directory, "am/final.mdl").isFile && File(directory, "conf/mfcc.conf").isFile && File(directory, "graph").isDirectory

  private fun installModel(language: String): Boolean = synchronized(modelLocks.getOrPut(language) { Any() }) {
    val spec = specs.getValue(language)
    val target = modelDirectory(language) ?: throw IllegalStateException("مساحة تخزين النموذج غير متاحة.")
    if (isUsableModel(target)) return@synchronized true

    val parent = target.parentFile ?: throw IllegalStateException("مسار النموذج غير صالح.")
    if (!parent.exists() && !parent.mkdirs()) throw IllegalStateException("تعذر إنشاء مجلد النماذج المحلي.")
    val archive = File(parent, "${spec.name}.zip.part")
    val staging = File(parent, "${spec.name}.extracting")
    archive.delete()
    staging.deleteRecursively()
    val state = DownloadState(total = spec.expectedBytes)
    downloadStates[language] = state

    try {
      downloadArchive(spec.url, archive, state)
      extractSafely(archive, staging)
      val modelRoot = findModelRoot(staging) ?: throw IllegalStateException("ملف النموذج غير مكتمل أو غير متوافق.")
      if (!isUsableModel(modelRoot)) throw IllegalStateException("مكونات نموذج الكلام المطلوبة غير موجودة.")
      target.deleteRecursively()
      val ready = if (modelRoot == staging) staging else modelRoot
      if (!ready.renameTo(target)) {
        copyDirectory(ready, target)
        if (!isUsableModel(target)) throw IllegalStateException("تعذر تثبيت ملفات النموذج المحلية.")
      }
      true
    } finally {
      archive.delete()
      staging.deleteRecursively()
    }
  }

  private fun downloadArchive(address: String, destination: File, state: DownloadState) {
    val url = URL(address)
    require(url.protocol == "https" && url.host == "alphacephei.com" && url.path.endsWith(".zip")) {
      "مصدر تنزيل النموذج غير موثوق."
    }
    val connection = (url.openConnection() as HttpURLConnection).apply {
      connectTimeout = 20_000
      readTimeout = 45_000
      instanceFollowRedirects = false
      requestMethod = "GET"
      setRequestProperty("User-Agent", "SmartVideoOrganizer/1.0 (on-device model download)")
    }
    try {
      val response = connection.responseCode
      if (response !in 200..299) throw IllegalStateException("تعذر تنزيل النموذج (HTTP $response).")
      val responseLength = connection.contentLengthLong
      if (responseLength > 0) state.total = responseLength
      var written = 0L
      BufferedInputStream(connection.inputStream).use { input ->
        BufferedOutputStream(FileOutputStream(destination)).use { output ->
          val buffer = ByteArray(64 * 1024)
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            output.write(buffer, 0, count)
            written += count
            state.bytes = written
            if (written > 800L * 1024L * 1024L) throw IllegalStateException("حجم النموذج أكبر من الحد الآمن.")
          }
          output.flush()
        }
      }
      if (written < 1024L * 1024L) throw IllegalStateException("ملف النموذج الذي تم تنزيله أصغر من المتوقع.")
    } finally {
      connection.disconnect()
    }
  }

  private fun extractSafely(archive: File, destination: File) {
    if (!destination.mkdirs()) throw IllegalStateException("تعذر تجهيز مجلد فك النموذج.")
    val root = destination.canonicalFile
    var totalExpanded = 0L
    ZipInputStream(BufferedInputStream(archive.inputStream())).use { zip ->
      while (true) {
        val entry = zip.nextEntry ?: break
        val output = File(destination, entry.name)
        val canonical = output.canonicalFile
        if (canonical != root && !canonical.path.startsWith(root.path + File.separator)) {
          throw IllegalStateException("يحتوي أرشيف النموذج على مسار غير آمن.")
        }
        if (entry.isDirectory) {
          if (!output.exists() && !output.mkdirs()) throw IllegalStateException("تعذر فك مجلد من النموذج.")
        } else {
          val parent = output.parentFile ?: throw IllegalStateException("مسار ملف النموذج غير صالح.")
          if (!parent.exists() && !parent.mkdirs()) throw IllegalStateException("تعذر إنشاء مجلد أثناء فك النموذج.")
          FileOutputStream(output).use { stream ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
              val count = zip.read(buffer)
              if (count < 0) break
              totalExpanded += count
              if (totalExpanded > 1_000L * 1024L * 1024L) throw IllegalStateException("حجم فك النموذج تجاوز الحد الآمن.")
              stream.write(buffer, 0, count)
            }
          }
        }
        zip.closeEntry()
      }
    }
  }

  private fun findModelRoot(root: File): File? {
    if (File(root, "am/final.mdl").isFile) return root
    return root.listFiles()?.firstOrNull { it.isDirectory && File(it, "am/final.mdl").isFile }
  }

  private fun copyDirectory(source: File, destination: File) {
    if (!destination.exists() && !destination.mkdirs()) throw IllegalStateException("تعذر تثبيت مجلد النموذج.")
    source.walkTopDown().forEach { file ->
      val relative = file.relativeTo(source).path
      val output = if (relative.isEmpty()) destination else File(destination, relative)
      if (file.isDirectory) {
        if (!output.exists() && !output.mkdirs()) throw IllegalStateException("تعذر إنشاء مجلد النموذج.")
      } else {
        file.copyTo(output, overwrite = true)
      }
    }
  }

  private fun transcribeVideo(videoUri: String, languagesJson: String, requestedSeconds: Double): List<Map<String, Any>> {
    val uri = Uri.parse(videoUri)
    require(uri.scheme == "content" || uri.scheme == "file") { "يُقبل مصدر فيديو محلي فقط." }
    val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
    val mime = context.contentResolver.getType(uri)
    require(mime == null || mime.startsWith("video/")) { "تم رفض مصدر غير فيديو قبل استخراج الصوت." }
    val languages = JSONArray(languagesJson).let { array -> (0 until array.length()).map { array.getString(it) }.distinct() }
    require(languages.isNotEmpty() && languages.all { it in specs }) { "قائمة نماذج اللغة غير صالحة." }
    require(languages.all { modelDirectory(it)?.let(::isUsableModel) == true }) { "لم يتم تثبيت جميع نماذج الكلام المطلوبة." }
    val limitSeconds = requestedSeconds.coerceIn(0.1, 20.0)
    val pcm = decodeFirstAudio(uri, limitSeconds)
    if (pcm.isEmpty()) return emptyList()
    return languages.map { language -> transcribeWithModel(language, pcm) }
  }

  private fun decodeFirstAudio(uri: Uri, maxSeconds: Double): ByteArray {
    val context = appContext.reactContext ?: throw IllegalStateException("سياق التطبيق غير متاح.")
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      extractor.setDataSource(context, uri, null)
      var audioTrack = -1
      var inputSampleRate = 0
      var inputChannels = 0
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
        if (mime.startsWith("audio/")) {
          audioTrack = index
          inputSampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          inputChannels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          break
        }
      }
      if (audioTrack < 0) return byteArrayOf()
      extractor.selectTrack(audioTrack)
      val inputFormat = extractor.getTrackFormat(audioTrack)
      val mime = inputFormat.getString(MediaFormat.KEY_MIME) ?: throw IllegalStateException("ترميز الصوت غير معروف.")
      codec = MediaCodec.createDecoderByType(mime)
      codec.configure(inputFormat, null, null, 0)
      codec.start()

      val output = java.io.ByteArrayOutputStream()
      val info = MediaCodec.BufferInfo()
      var inputEnded = false
      var outputEnded = false
      var outputSampleRate = inputSampleRate
      var outputChannels = inputChannels
      var outputPcmEncoding = 2 // AudioFormat.ENCODING_PCM_16BIT
      val deadlineNanos = System.nanoTime() + 90_000_000_000L
      while (!outputEnded && System.nanoTime() < deadlineNanos) {
        if (!inputEnded) {
          val inputIndex = codec.dequeueInputBuffer(10_000)
          if (inputIndex >= 0) {
            val inputBuffer = codec.getInputBuffer(inputIndex) ?: throw IllegalStateException("تعذر تجهيز مخزن فك الصوت.")
            val sampleSize = extractor.readSampleData(inputBuffer, 0)
            val timeUs = extractor.sampleTime
            if (sampleSize < 0 || timeUs >= (maxSeconds * 1_000_000.0).toLong()) {
              codec.queueInputBuffer(inputIndex, 0, 0, max(0L, timeUs), MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputEnded = true
            } else {
              codec.queueInputBuffer(inputIndex, 0, sampleSize, max(0L, timeUs), 0)
              extractor.advance()
            }
          }
        }

        val outputIndex = codec.dequeueOutputBuffer(info, 10_000)
        if (outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val format = codec.outputFormat
          if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) outputSampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) outputChannels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          if (Build.VERSION.SDK_INT >= 24 && format.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
            outputPcmEncoding = format.getInteger(MediaFormat.KEY_PCM_ENCODING)
          }
        } else if (outputIndex >= 0) {
          val buffer = codec.getOutputBuffer(outputIndex)
          if (buffer != null && info.size > 0) {
            buffer.position(info.offset)
            buffer.limit(info.offset + info.size)
            val chunk = ByteArray(buffer.remaining())
            buffer.get(chunk)
            output.write(chunk)
          }
          outputEnded = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
          codec.releaseOutputBuffer(outputIndex, false)
          if (info.presentationTimeUs >= (maxSeconds * 1_000_000.0).toLong()) outputEnded = true
        }
      }
      if (System.nanoTime() >= deadlineNanos) throw IllegalStateException("استغرق فك أول 20 ثانية من الصوت وقتاً أطول من الحد الآمن.")
      val decoded = output.toByteArray()
      return convertToVoskPcm(decoded, outputSampleRate, outputChannels, outputPcmEncoding, maxSeconds)
    } finally {
      try { codec?.stop() } catch (_: Exception) {}
      try { codec?.release() } catch (_: Exception) {}
      try { extractor.release() } catch (_: Exception) {}
    }
  }

  private fun convertToVoskPcm(bytes: ByteArray, sampleRate: Int, channels: Int, encoding: Int, maxSeconds: Double): ByteArray {
    if (sampleRate <= 0 || channels <= 0) throw IllegalStateException("معدل أو عدد قنوات الصوت غير صالح.")
    val bytesPerSample = if (encoding == 4) 4 else 2 // PCM_FLOAT or PCM_16BIT.
    val frameBytes = channels * bytesPerSample
    val inputFrames = bytes.size / frameBytes
    if (inputFrames == 0) return byteArrayOf()
    val input = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    val maxOutputFrames = (maxSeconds * 16_000).toInt()
    val targetFrames = minOf(maxOutputFrames, floor(inputFrames.toDouble() * 16_000 / sampleRate).toInt())
    val output = ByteBuffer.allocate(targetFrames * 2).order(ByteOrder.LITTLE_ENDIAN)
    for (targetIndex in 0 until targetFrames) {
      val sourcePosition = targetIndex.toDouble() * sampleRate / 16_000.0
      val firstFrame = sourcePosition.toInt().coerceAtMost(inputFrames - 1)
      val secondFrame = minOf(firstFrame + 1, inputFrames - 1)
      val fraction = sourcePosition - firstFrame
      var mixed = 0.0
      for (channel in 0 until channels) {
        val firstOffset = firstFrame * frameBytes + channel * bytesPerSample
        val secondOffset = secondFrame * frameBytes + channel * bytesPerSample
        val first = if (bytesPerSample == 4) input.getFloat(firstOffset).toDouble() else input.getShort(firstOffset).toDouble() / 32768.0
        val second = if (bytesPerSample == 4) input.getFloat(secondOffset).toDouble() else input.getShort(secondOffset).toDouble() / 32768.0
        mixed += first + (second - first) * fraction
      }
      val short = (mixed / channels * 32767.0).toInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
      output.putShort(short)
    }
    return output.array()
  }

  private fun transcribeWithModel(language: String, pcm: ByteArray): Map<String, Any> {
    val directory = modelDirectory(language) ?: throw IllegalStateException("مسار النموذج غير متاح.")
    val model = Model(directory.absolutePath)
    val recognizer = try { Recognizer(model, 16_000.0f) } catch (error: Exception) { model.close(); throw error }
    try {
      recognizer.setWords(true)
      var weightedConfidence = 0.0
      var wordCount = 0
      var offset = 0
      val chunkSize = 8_192
      while (offset < pcm.size) {
        val length = minOf(chunkSize, pcm.size - offset)
        val chunk = pcm.copyOfRange(offset, offset + length)
        if (recognizer.acceptWaveForm(chunk, chunk.size)) {
          val parsed = JSONObject(recognizer.result)
          val words = parsed.optJSONArray("result")
          if (words != null) for (index in 0 until words.length()) {
            val confidence = words.optJSONObject(index)?.optDouble("conf", Double.NaN) ?: Double.NaN
            if (confidence.isFinite()) { weightedConfidence += confidence; wordCount += 1 }
          }
        }
        offset += length
      }
      val final = JSONObject(recognizer.finalResult)
      val finalWords = final.optJSONArray("result")
      if (finalWords != null) for (index in 0 until finalWords.length()) {
        val confidence = finalWords.optJSONObject(index)?.optDouble("conf", Double.NaN) ?: Double.NaN
        if (confidence.isFinite()) { weightedConfidence += confidence; wordCount += 1 }
      }
      val text = final.optString("text", "").trim()
      val confidence = if (wordCount > 0) weightedConfidence / wordCount else if (text.isNotEmpty()) 0.45 else 0.0
      return mapOf("language" to language, "text" to text, "confidence" to confidence)
    } finally {
      recognizer.close()
      model.close()
    }
  }
}
