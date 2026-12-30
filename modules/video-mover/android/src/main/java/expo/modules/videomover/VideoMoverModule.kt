package expo.modules.videomover

import android.app.Activity
import android.content.ContentUris
import android.content.ContentValues
import android.provider.MediaStore
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class VideoMoverModule : Module() {
  private val requestCode = 24118
  private var pendingMove: PendingMove? = null

  override fun definition() = ModuleDefinition {
    Name("VideoMover")

    AsyncFunction("getVideoSnapshot") { id: String ->
      querySnapshot(uriForId(id))?.toMap() ?: throw IllegalStateException("لم يعد صف الفيديو موجوداً في MediaStore.")
    }

    AsyncFunction("moveVideo") { id: String, expectedSize: Double, expectedPath: String, destinationPath: String, destinationKind: String, promise: Promise ->
      val activity = appContext.activityProvider?.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "لا توجد نافذة Android لطلب موافقة المستخدم.", null)
      } else if (Build.VERSION.SDK_INT < 30) {
        promise.reject("E_API", "يتطلب تحريك MediaStore Android 11 أو أحدث.", null)
      } else if (pendingMove != null) {
        promise.reject("E_BUSY", "هناك طلب نقل آخر قيد الانتظار.", null)
      } else {
        try {
          val uri = uriForId(id)
          val before = querySnapshot(uri) ?: throw IllegalStateException("لم يعثر MediaStore على الفيديو المطلوب.")
          val size = expectedSize.toLong()
          if (expectedSize <= 0 || expectedSize != size.toDouble() || before.id != id || before.fileSizeBytes != size || before.relativePath != expectedPath) {
            throw IllegalStateException("تغير معرّف الفيديو أو مساره أو حجمه قبل الحركة.")
          }
          validateDestination(destinationPath, destinationKind)
          if (destinationPath == expectedPath) throw IllegalStateException("مسار المصدر والوجهة متطابقان.")

          val writeRequest = MediaStore.createWriteRequest(activity.contentResolver, listOf(uri))
          pendingMove = PendingMove(uri, id, size, expectedPath, destinationPath, promise)
          @Suppress("DEPRECATION")
          activity.startIntentSenderForResult(writeRequest.intentSender, requestCode, null, 0, 0, 0)
        } catch (error: Exception) {
          promise.reject("E_MOVE_REQUEST", error.message ?: "تعذر إنشاء طلب النقل.", error)
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == requestCode) {
        val operation = pendingMove
        pendingMove = null
        if (operation != null) {
          if (payload.resultCode != Activity.RESULT_OK) {
            operation.promise.reject("E_PERMISSION_DENIED", "لم يمنح Android موافقة تعديل الفيديو؛ لم تُنفذ الحركة.", null)
          } else {
            try {
              completeMove(operation)
            } catch (error: Exception) {
              operation.promise.reject("E_MOVE_VERIFY", error.message ?: "تعذر التحقق من نتيجة الحركة.", error)
            }
          }
        }
      }
    }
  }

  private fun completeMove(operation: PendingMove) {
    val resolver = appContext.activityProvider?.currentActivity?.contentResolver
      ?: throw IllegalStateException("تعذر الوصول إلى MediaStore بعد موافقة Android.")
    val before = querySnapshot(operation.uri) ?: throw IllegalStateException("اختفى صف الفيديو بعد الموافقة؛ لا حذف.")
    if (before.id != operation.id || before.fileSizeBytes != operation.size || before.relativePath != operation.fromPath) {
      throw IllegalStateException("تغير الأصل بعد الموافقة؛ أوقفنا الحركة دون حذف.")
    }

    val values = ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, operation.toPath) }
    resolver.update(operation.uri, values, null, null)
    val after = querySnapshot(operation.uri)
    if (after != null && after.id == operation.id && after.fileSizeBytes == operation.size && after.relativePath == operation.toPath) {
      operation.promise.resolve(after.toMap())
      return
    }

    // If Android reports a partial/unexpected result, try only to restore the same row to its source.
    val current = querySnapshot(operation.uri)
    if (current != null && current.id == operation.id && current.fileSizeBytes == operation.size && current.relativePath == operation.toPath) {
      val restore = ContentValues().apply { put(MediaStore.MediaColumns.RELATIVE_PATH, operation.fromPath) }
      resolver.update(operation.uri, restore, null, null)
      val restored = querySnapshot(operation.uri)
      if (restored != null && restored.id == operation.id && restored.fileSizeBytes == operation.size && restored.relativePath == operation.fromPath) {
        throw IllegalStateException("تعذر إثبات الوجهة؛ أُعيد الأصل إلى مساره السابق دون حذف.")
      }
    }
    throw IllegalStateException("حالة الحركة غير مؤكدة. بقيت بيانات المحاولة في السجل؛ لا تحذف الملف يدوياً.")
  }

  private fun uriForId(id: String): Uri {
    if (id.startsWith("content://")) return Uri.parse(id)
    val numericId = id.toLongOrNull() ?: throw IllegalArgumentException("معرف MediaStore غير صالح.")
    return ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, numericId)
  }

  private fun validateDestination(path: String, destinationKind: String) {
    if (destinationKind != "category" && destinationKind != "restore") {
      throw IllegalArgumentException("نوع وجهة النقل غير معروف.")
    }

    val safeRelativePath =
      !path.startsWith("/") &&
        !path.contains('\\') &&
        !path.contains(':') &&
        !path.contains("//") &&
        path.none { it.code < 0x20 || it.code == 0x7f } &&
        path.split('/').none { it == "." || it == ".." }

    val validCategoryPath = destinationKind != "category" || (path.startsWith("Movies/") && path.endsWith("/"))
    if (!safeRelativePath || !validCategoryPath) {
      throw IllegalArgumentException("مسار الوجهة ليس مساراً نسبياً آمناً؛ تبقى وجهة التصنيف ضمن Movies/.")
    }
  }

  private fun querySnapshot(uri: Uri): VideoSnapshot? {
    val projection = arrayOf(
      MediaStore.MediaColumns._ID,
      MediaStore.MediaColumns.DISPLAY_NAME,
      MediaStore.MediaColumns.SIZE,
      MediaStore.MediaColumns.RELATIVE_PATH,
      MediaStore.MediaColumns.MIME_TYPE,
    )
    return appContext.activityProvider?.currentActivity?.contentResolver?.query(uri, projection, null, null, null)?.use { cursor ->
      if (!cursor.moveToFirst()) return@use null
      val id = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)).toString()
      val name = cursor.getString(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME)) ?: ""
      val size = cursor.getLong(cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE))
      val pathIndex = cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
      val path = if (pathIndex >= 0) cursor.getString(pathIndex) ?: "" else ""
      val mimeIndex = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
      val mime = if (mimeIndex >= 0) cursor.getString(mimeIndex) ?: "" else ""
      if (!mime.startsWith("video/")) throw IllegalStateException("رفضنا أصلاً لا يحمل MIME للفيديو.")
      VideoSnapshot(id, name, path, size)
    }
  }

  private data class PendingMove(
    val uri: Uri,
    val id: String,
    val size: Long,
    val fromPath: String,
    val toPath: String,
    val promise: Promise,
  )

  private data class VideoSnapshot(val id: String, val filename: String, val relativePath: String, val fileSizeBytes: Long) {
    fun toMap(): Map<String, Any> = mapOf(
      "id" to id,
      "filename" to filename,
      "relativePath" to relativePath,
      "fileSizeBytes" to fileSizeBytes.toDouble(),
      "mediaType" to "video",
    )
  }
}
