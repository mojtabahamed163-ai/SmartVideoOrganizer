import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams, useRouter } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { analyzeVideoLocally, type ProcessingMode } from "@/lib/videoOrganizer/analyze";
import { downloadAudioModel, getAudioModelDownloadProgress, getAudioModelStatus, getStoredBatchCandidates, updateStoredBatchState } from "@/lib/videoOrganizer/audio";
import { buildCategoryBatches, MINIMUM_BATCH_SIZE, type VideoCandidate } from "@/lib/videoOrganizer/batch-queue";
import { VIDEO_CATEGORIES } from "@/lib/videoOrganizer/types";
import { isSafeVideoFolderName, normalizeVideoFolderName } from "@/lib/videoOrganizer/folder-names";
import { readSortHistory, saveSortHistoryEntry } from "@/lib/videoOrganizer/history";
import { getVideosByIds, getVideosForFolder, getVideoPermissionState, getVideoRelativePath, moveVideoToCategory } from "@/lib/videoOrganizer/media";
import { UnsafeRestoreDestinationError } from "@/lib/videoOrganizer/move-contract";
import { getAppPalette } from "@/lib/videoOrganizer/ui";
import type { SortHistoryEntry } from "@/lib/videoOrganizer/types";
import type { HumanReviewHandler, HumanReviewRequest, ReviewDecision } from "@/lib/videoOrganizer/learning";
import { useThemeContext } from "@/lib/theme-provider";

function ReviewPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.muted = true;
    instance.loop = true;
    instance.play();
  });
  return <VideoView player={player} style={styles.reviewVideo} nativeControls={false} contentFit="contain" />;
}

export default function SortScreen() {
  useKeepAwake();
  const router = useRouter();
  const params = useLocalSearchParams<{ folderId?: string; folderName?: string }>();
  const folderId = Array.isArray(params.folderId) ? params.folderId[0] : params.folderId ?? "";
  const folderName = Array.isArray(params.folderName) ? params.folderName[0] : params.folderName ?? "المجلد المحدد";
  const { colorScheme } = useThemeContext();
  const colors = getAppPalette(colorScheme === "dark");
  const [mode, setMode] = useState<ProcessingMode>("fast");
  const [modelStatus, setModelStatus] = useState({ arabic: false, english: false });
  const [downloadingLanguage, setDownloadingLanguage] = useState<"arabic" | "english" | null>(null);
  const [modelDownloadProgress, setModelDownloadProgress] = useState(0);
  const [modelError, setModelError] = useState("");
  const modeRef = useRef<ProcessingMode>("fast");
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const cancelRef = useRef(false);
  const sortActiveRef = useRef(false);
  const [started, setStarted] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);
  const [total, setTotal] = useState(0);
  const [processed, setProcessed] = useState(0);
  const [currentName, setCurrentName] = useState("");
  const [movedCount, setMovedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [reviewRequest, setReviewRequest] = useState<HumanReviewRequest | null>(null);
  const [reviewFolderDraft, setReviewFolderDraft] = useState("");
  const [reviewError, setReviewError] = useState("");
  const reviewResolveRef = useRef<((decision: ReviewDecision) => void) | null>(null);

  useEffect(() => {
    if (Platform.OS === "android") void getAudioModelStatus().then(setModelStatus).catch(() => undefined);
  }, []);

  useEffect(() => () => {
    reviewResolveRef.current?.({ kind: "cancel" });
    reviewResolveRef.current = null;
  }, []);

  const requestHumanReview: HumanReviewHandler = (request) => new Promise((resolve) => {
    reviewResolveRef.current = resolve;
    setReviewFolderDraft("");
    setReviewError("");
    setReviewRequest(request);
  });

  const finishReview = (decision: ReviewDecision) => {
    const resolve = reviewResolveRef.current;
    reviewResolveRef.current = null;
    setReviewRequest(null);
    resolve?.(decision);
  };

  const installModel = async (language: "arabic" | "english") => {
    if (downloadingLanguage) return;
    setModelError("");
    setDownloadingLanguage(language);
    setModelDownloadProgress(0);
    const timer = setInterval(() => {
      void getAudioModelDownloadProgress(language).then((progress) => {
        if (progress.totalBytes > 0) setModelDownloadProgress(Math.min(1, progress.bytesDownloaded / progress.totalBytes));
      }).catch(() => undefined);
    }, 700);
    try {
      await downloadAudioModel(language);
      setModelStatus((status) => ({ ...status, [language]: true }));
      setModelDownloadProgress(1);
    } catch (caught) {
      setModelError(caught instanceof Error ? caught.message : "تعذر تثبيت نموذج الكلام.");
    } finally {
      clearInterval(timer);
      setDownloadingLanguage(null);
    }
  };

  const runSort = async () => {
    if (sortActiveRef.current) return;
    sortActiveRef.current = true;
    const historyId = `${Date.now()}`;
    const entry: SortHistoryEntry = {
      id: historyId,
      folderName,
      startedAt: new Date().toISOString(),
      processed: 0,
      moved: [],
      categories: {},
      cancelled: false,
    };
    let unsafeRootSkipped = 0;
    try {
      if (Platform.OS !== "android") throw new Error("افتح التطبيق على Android لفرز فيديوهات الجهاز. معاينة الويب لا تملك صلاحية الوصول إلى الملفات.");
      const permission = await getVideoPermissionState();
      if (!permission.granted) throw new Error("إذن الوصول إلى الوسائط غير متاح. ارجع إلى المكتبة وامنح الإذن المطلوب؛ التطبيق يعالج الفيديوهات فقط.");
      const videos = await getVideosForFolder(folderId);
      setTotal(videos.length);
      if (videos.length === 0) {
        setSummary("لم نعثر على فيديوهات في هذا المجلد؛ لم يتم فحص الصور أو نقل أي ملف.");
        setDone(true);
        setBusy(false);
        return;
      }

      for (const video of videos) {
        if (cancelRef.current) break;
        while (pausedRef.current && !cancelRef.current) await new Promise((resolve) => setTimeout(resolve, 180));
        if (cancelRef.current) break;
        setCurrentName(video.filename);
        try {
          const result = await analyzeVideoLocally(video, modeRef.current, requestHumanReview);
          if (!result || !result.category) setSkippedCount((count) => count + 1);
        } catch (caught) {
          if (caught instanceof Error && caught.message.includes("سجل النقل")) throw caught;
          if (caught instanceof UnsafeRestoreDestinationError) unsafeRootSkipped += 1;
          if (caught instanceof Error && caught.message.includes("بيانات المحاولة")) {
            setError("تعذر تأكيد حالة أحد الفيديوهات. أُبقيت تفاصيله في السجل لإعادة المحاولة؛ لا تحذف أي ملف يدوياً.");
          }
          setSkippedCount((count) => count + 1);
        }
        entry.processed += 1;
        setProcessed(entry.processed);
        if (modeRef.current === "battery") await new Promise((resolve) => setTimeout(resolve, 220));
      }

      const storedCandidates = cancelRef.current ? [] : await getStoredBatchCandidates();
      const eligibleCandidates: VideoCandidate[] = storedCandidates
        .filter((candidate) => isSafeVideoFolderName(candidate.category))
        .map((candidate) => ({ ...candidate, category: candidate.category }));
      const { readyBatches, waiting } = buildCategoryBatches(eligibleCandidates, []);
      const savedHistory = await readSortHistory();
      const unresolvedMoveIds = new Set(
        savedHistory.flatMap((history) => history.moved.filter((move) => move.state === "pending").map((move) => move.videoId)),
      );
      for (const [rawCategory, candidates] of Object.entries(readyBatches)) {
        if (!candidates?.length) continue;
        const category = rawCategory;
        const candidateIds = candidates.map((candidate) => candidate.videoId);
        await updateStoredBatchState(candidateIds, "ready");
        const batchVideos = await getVideosByIds(candidateIds);
        const videosById = new Map(batchVideos.map((video) => [video.id, video]));
        const missingIds = candidateIds.filter((videoId) => !videosById.has(videoId));
        if (missingIds.length > 0) await updateStoredBatchState(missingIds, "stale");
        if (batchVideos.some((video) => video.albumName !== folderName)) entry.folderName = "دفعة من عدة مجلدات";

        for (const candidate of candidates) {
          const video = videosById.get(candidate.videoId);
          if (!video || unresolvedMoveIds.has(candidate.videoId)) continue;
          setCurrentName(video.filename);
          try {
            const expectedPath = `Movies/فيديوهات_مرتبة - ${category}/`;
            const currentPath = await getVideoRelativePath(video.id);
            if (currentPath === expectedPath) {
              await updateStoredBatchState([video.id], "moved");
              continue;
            }
            const moved = await moveVideoToCategory(video, category, async (pending) => {
              entry.moved.push(pending);
              await saveSortHistoryEntry(entry);
            });
            const pendingIndex = entry.moved.findIndex((item) => item.videoId === moved.videoId && item.state === "pending");
            if (pendingIndex >= 0) entry.moved[pendingIndex] = moved;
            entry.categories[category] = (entry.categories[category] ?? 0) + 1;
            await updateStoredBatchState([video.id], "moved");
            setMovedCount(entry.moved.filter((item) => item.state !== "pending").length);
            await saveSortHistoryEntry(entry);
          } catch (caught) {
            if (caught instanceof Error && caught.message.includes("سجل النقل")) throw caught;
            if (caught instanceof UnsafeRestoreDestinationError) unsafeRootSkipped += 1;
            if (caught instanceof Error && caught.message.includes("بيانات المحاولة")) {
              setError("تعذر تأكيد حالة أحد الفيديوهات. أُبقيت تفاصيله في السجل لإعادة المحاولة؛ لا تحذف أي ملف يدوياً.");
            }
            setSkippedCount((count) => count + 1);
          }
        }
      }
      setMovedCount(entry.moved.filter((item) => item.state !== "pending").length);

      entry.cancelled = cancelRef.current;
      await saveSortHistoryEntry(entry);
      setWasCancelled(cancelRef.current);
      const rootNotice = unsafeRootSkipped > 0
        ? ` تُرك ${unsafeRootSkipped.toLocaleString("ar")} فيديو في جذر التخزين دون نقل؛ لأن Android لا يضمن استعادته إلى الجذر عند التراجع.`
        : "";
      const waitingNotice = waiting.size > 0
        ? ` بقي ${waiting.size.toLocaleString("ar")} فيديو مصنفاً في قائمة انتظار محلية؛ لن يُنشأ مجلد لفئة حتى تكتمل مجموعة من ${MINIMUM_BATCH_SIZE} فيديوهات.`
        : "";
      setSummary(cancelRef.current
        ? `أُوقفت العملية بعد الفيديو الحالي. يمكنك التراجع عن الفيديوهات التي نُقلت من السجل.${rootNotice}${waitingNotice}`
        : `اكتملت المعالجة المحلية. العناصر غير الواضحة بقيت في مواقعها الأصلية.${rootNotice}${waitingNotice}`);
      setDone(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "تعذّر بدء الفرز.");
      if (entry.processed > 0 || entry.moved.length > 0) {
        entry.cancelled = cancelRef.current;
        try {
          await saveSortHistoryEntry(entry);
        } catch {
          setError("تعذر تحديث السجل المحلي؛ أُوقفت الحركة لحماية الفيديوهات، ولا تحذف أي ملف يدوياً.");
        }
      }
    } finally {
      sortActiveRef.current = false;
      setBusy(false);
    }
  };

  const start = () => {
    if (sortActiveRef.current) return;
    setStarted(true);
    setBusy(true);
    void runSort();
  };

  const togglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
  };

  const cancel = () => {
    cancelRef.current = true;
    pausedRef.current = false;
    setPaused(false);
  };

  const setProcessingMode = (next: ProcessingMode) => {
    modeRef.current = next;
    setMode(next);
  };

  const progress = total > 0 ? Math.min(100, (processed / total) * 100) : 0;
  const percent = Math.round(progress);

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={[styles.content, { backgroundColor: colors.background }]}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={[styles.backButton, { backgroundColor: colors.surface, borderColor: colors.border }]}><MaterialCommunityIcons name="arrow-right" size={20} color={colors.text} /></Pressable>
          <View style={styles.heading}>
            <Text style={[styles.kicker, { color: colors.primary }]}>عملية محلية على هذا الجهاز</Text>
            <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>{done ? "ملخص الفرز" : started ? "الفرز المباشر" : "تهيئة الفرز"}</Text>
          </View>
          <View style={{ width: 42 }} />
        </View>

        <View style={[styles.folderBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.folderIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="folder-play-outline" size={23} color={colors.primary} /></View>
          <View style={styles.folderText}>
            <Text style={[styles.smallLabel, { color: colors.muted }]}>المجلد المحدد</Text>
            <Text numberOfLines={1} style={[styles.folderName, { color: colors.text }]}>{folderName}</Text>
          </View>
        </View>

        {!started && Platform.OS === "android" && (
          <View style={[styles.modelCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.modelHeading}>
              <MaterialCommunityIcons name="microphone-message" size={20} color={colors.primary} />
              <View style={styles.modelCopy}>
                <Text style={[styles.modelTitle, { color: colors.text }]}>تحليل الكلام دون إنترنت</Text>
                <Text style={[styles.modelHint, { color: colors.muted }]}>اختياري — نزّل النموذج مرة واحدة، ثم يُحلّل أول ٢٠ ثانية على الجهاز.</Text>
              </View>
            </View>
            <View style={styles.modelOptions}>
              <Pressable disabled={!!downloadingLanguage || modelStatus.arabic} onPress={() => void installModel("arabic")} style={[styles.modelOption, { borderColor: colors.border }, (!!downloadingLanguage || modelStatus.arabic) && { opacity: 0.68 }]}>
                <Text style={[styles.modelOptionText, { color: colors.text }]}>{modelStatus.arabic ? "العربية · جاهز" : downloadingLanguage === "arabic" ? "جارٍ التنزيل…" : "العربية · ٣٣٣ م.ب"}</Text>
                {!modelStatus.arabic && downloadingLanguage !== "arabic" && <MaterialCommunityIcons name="download-outline" size={16} color={colors.primary} />}
              </Pressable>
              <Pressable disabled={!!downloadingLanguage || modelStatus.english} onPress={() => void installModel("english")} style={[styles.modelOption, { borderColor: colors.border }, (!!downloadingLanguage || modelStatus.english) && { opacity: 0.68 }]}>
                <Text style={[styles.modelOptionText, { color: colors.text }]}>{modelStatus.english ? "الإنجليزية · جاهز" : downloadingLanguage === "english" ? "جارٍ التنزيل…" : "الإنجليزية · ٤١ م.ب"}</Text>
                {!modelStatus.english && downloadingLanguage !== "english" && <MaterialCommunityIcons name="download-outline" size={16} color={colors.primary} />}
              </Pressable>
            </View>
            {downloadingLanguage && (
              <View style={styles.modelProgressBlock}>
                <View style={[styles.track, { backgroundColor: colors.elevated }]}><View style={[styles.fill, { backgroundColor: colors.primary, width: `${Math.round(modelDownloadProgress * 100)}%` }]} /></View>
                <Text style={[styles.modelHint, { color: colors.muted }]}>{Math.round(modelDownloadProgress * 100).toLocaleString("ar")}٪ — يستخدم الاتصال لتنزيل النموذج الرسمي فقط.</Text>
              </View>
            )}
            {modelError ? <Text style={[styles.modelError, { color: colors.danger }]}>{modelError}</Text> : null}
            <Text style={[styles.modelFooter, { color: colors.muted }]}>تُحلّل ملفات الفيديو محلياً ولا تُرفع؛ إن لم تثبّت نموذجاً يعمل الفرز بالنصوص المرئية فقط.</Text>
          </View>
        )}

        <View style={[styles.progressCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.progressTop}>
            <View style={styles.statBox}>
              <Text style={[styles.statValue, { color: colors.text }]}>{processed.toLocaleString("ar")} / {total.toLocaleString("ar")}</Text>
              <Text style={[styles.statLabel, { color: colors.muted }]}>فيديو تمت معالجته</Text>
            </View>
            <View style={[styles.percentBadge, { backgroundColor: colors.softAccent }]}><Text style={[styles.percentText, { color: colors.primary }]}>{percent.toLocaleString("ar")}٪</Text></View>
          </View>
          <View style={[styles.track, { backgroundColor: colors.elevated }]}><View style={[styles.fill, { backgroundColor: colors.primary, width: `${progress}%` }]} /></View>
          <View style={styles.currentRow}>
            {busy && !paused ? <ActivityIndicator size="small" color={colors.primary} /> : <MaterialCommunityIcons name={paused ? "pause-circle-outline" : done ? "check-circle-outline" : "movie-open-outline"} size={19} color={done ? colors.success : colors.muted} />}
            <Text numberOfLines={2} style={[styles.currentName, { color: colors.muted }]}>{paused ? "متوقف مؤقتاً — سيُستأنف بعد الفيديو الحالي" : currentName || (busy ? "جارٍ تجهيز قائمة الفيديوهات..." : started ? "انتهت المعالجة" : "جاهز للبدء عند تأكيدك")}</Text>
          </View>
        </View>

        {!done && !error && (
          <View style={[styles.modeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.modeHead}>
              <View style={[styles.modeIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="tune-variant" size={20} color={colors.primary} /></View>
              <View style={styles.modeCopy}>
                <Text style={[styles.modeTitle, { color: colors.text }]}>طريقة المعالجة</Text>
                <Text style={[styles.modeHint, { color: colors.muted }]}>اختر توازناً بين السرعة واستهلاك الطاقة</Text>
              </View>
            </View>
            <View style={[styles.segment, { backgroundColor: colors.elevated }]}>
              <Pressable disabled={busy} onPress={() => setProcessingMode("battery")} style={[styles.segmentOption, mode === "battery" && { backgroundColor: colors.primary }, busy && { opacity: 0.65 }]}>
                <MaterialCommunityIcons name="battery-medium" size={16} color={mode === "battery" ? colors.primaryText : colors.muted} />
                <Text style={[styles.segmentText, { color: mode === "battery" ? colors.primaryText : colors.muted }]}>توفير البطارية</Text>
              </Pressable>
              <Pressable disabled={busy} onPress={() => setProcessingMode("fast")} style={[styles.segmentOption, mode === "fast" && { backgroundColor: colors.primary }, busy && { opacity: 0.65 }]}>
                <MaterialCommunityIcons name="flash-outline" size={16} color={mode === "fast" ? colors.primaryText : colors.muted} />
                <Text style={[styles.segmentText, { color: mode === "fast" ? colors.primaryText : colors.muted }]}>الوضع السريع</Text>
              </Pressable>
            </View>
          </View>
        )}

        {error ? (
          <View style={[styles.resultCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <MaterialCommunityIcons name="alert-circle-outline" size={24} color={colors.danger} />
            <Text style={[styles.resultTitle, { color: colors.text }]}>تعذّر تشغيل الفرز</Text>
            <Text style={[styles.resultBody, { color: colors.muted }]}>{error}</Text>
          </View>
        ) : done ? (
          <View style={[styles.resultCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.resultIcon, { backgroundColor: colors.softAccent }]}><MaterialCommunityIcons name="check-decagram-outline" size={25} color={colors.primary} /></View>
            <Text style={[styles.resultTitle, { color: colors.text }]}>{wasCancelled ? "تم إيقاف الفرز" : "انتهت العملية"}</Text>
            <Text style={[styles.resultBody, { color: colors.muted }]}>{summary}</Text>
            <View style={styles.metrics}>
              <View style={[styles.metric, { backgroundColor: colors.elevated }]}><Text style={[styles.metricValue, { color: colors.text }]}>{movedCount.toLocaleString("ar")}</Text><Text style={[styles.metricLabel, { color: colors.muted }]}>نُقل</Text></View>
              <View style={[styles.metric, { backgroundColor: colors.elevated }]}><Text style={[styles.metricValue, { color: colors.text }]}>{skippedCount.toLocaleString("ar")}</Text><Text style={[styles.metricLabel, { color: colors.muted }]}>تُرك مكانه</Text></View>
            </View>
          </View>
        ) : null}

        {!started && !error && (
          <Pressable onPress={start} style={[styles.primaryAction, { backgroundColor: colors.primary }]}>
            <Text style={[styles.primaryActionText, { color: colors.primaryText }]}>ابدأ فرز هذا المجلد</Text>
            <MaterialCommunityIcons name="play" size={18} color={colors.primaryText} />
          </Pressable>
        )}

        {busy && !error && !done && (
          <View style={styles.actions}>
            <Pressable onPress={togglePause} style={[styles.pauseButton, { borderColor: colors.border }]}>
              <MaterialCommunityIcons name={paused ? "play" : "pause"} size={19} color={colors.text} />
              <Text style={[styles.pauseText, { color: colors.text }]}>{paused ? "استئناف" : "إيقاف مؤقت"}</Text>
            </Pressable>
            <Pressable onPress={cancel} style={[styles.cancelButton, { backgroundColor: colors.softAccent }]}>
              <MaterialCommunityIcons name="close" size={18} color={colors.primary} />
              <Text style={[styles.cancelText, { color: colors.primary }]}>إلغاء</Text>
            </Pressable>
          </View>
        )}

        {(done || error) && (
          <View style={styles.footerActions}>
            <Pressable onPress={() => router.replace("/(tabs)/history")} style={[styles.primaryAction, { backgroundColor: colors.primary }]}>
              <Text style={[styles.primaryActionText, { color: colors.primaryText }]}>عرض السجل</Text>
              <MaterialCommunityIcons name="history" size={18} color={colors.primaryText} />
            </Pressable>
            <Pressable onPress={() => router.replace("/(tabs)")} style={[styles.secondaryAction, { borderColor: colors.border }]}><Text style={[styles.secondaryActionText, { color: colors.text }]}>العودة للمكتبة</Text></Pressable>
          </View>
        )}

        <View style={[styles.footnote, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
          <MaterialCommunityIcons name="shield-lock-outline" size={17} color={colors.primary} />
          <Text style={[styles.footnoteText, { color: colors.muted }]}>تُحلل إطارات الفيديو والصوت محلياً، ويُحفظ نص التحليل في Room على الجهاز. الصور لا تُفحص. الاتصال لا يُستخدم إلا عند اختيار تنزيل نموذج رسمي.</Text>
        </View>
      </ScrollView>
      <Modal visible={!!reviewRequest} transparent animationType="fade" onRequestClose={() => { cancelRef.current = true; finishReview({ kind: "cancel" }); }}>
        <View style={styles.reviewBackdrop}>
          <View style={[styles.reviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <ScrollView contentContainerStyle={styles.reviewContent} keyboardShouldPersistTaps="handled">
              <Text style={[styles.reviewTitle, { color: colors.text }]}>نحتاج اختيارك قبل متابعة الفرز</Text>
              <Text style={[styles.reviewHint, { color: colors.muted }]}>الثقة أقل من ٦٠٪، لكن وُجد نص ذو معنى. لن يُنقل هذا الفيديو قبل اختيارك.</Text>
              {reviewRequest ? <ReviewPreview key={reviewRequest.video.id} uri={reviewRequest.video.uri} /> : null}
              <Text style={[styles.reviewFilename, { color: colors.text }]}>{reviewRequest?.video.filename ?? ""}</Text>
              <View style={[styles.reviewTextBlock, { backgroundColor: colors.elevated }]}>
                <Text style={[styles.reviewLabel, { color: colors.primary }]}>النص المرئي المستخرج (OCR)</Text>
                <Text selectable style={[styles.reviewBody, { color: colors.text }]}>{reviewRequest?.result.extractedText.trim() || "لم يُستخرج نص مرئي."}</Text>
              </View>
              <View style={[styles.reviewTextBlock, { backgroundColor: colors.elevated }]}>
                <Text style={[styles.reviewLabel, { color: colors.primary }]}>التفريغ الصوتي المحلي</Text>
                <Text selectable style={[styles.reviewBody, { color: colors.text }]}>{reviewRequest?.result.speechText.trim() || "لم يُستخرج تفريغ صوتي."}</Text>
              </View>
              <Text style={[styles.reviewLabel, { color: colors.text }]}>اختر فئة محفوظة</Text>
              <View style={styles.reviewCategories}>
                {VIDEO_CATEGORIES.map((category) => (
                  <Pressable key={category} onPress={() => finishReview({ kind: "folder", folderName: category })} style={[styles.reviewCategory, { backgroundColor: colors.elevated, borderColor: colors.border }]}>
                    <Text style={[styles.reviewCategoryText, { color: colors.text }]}>{category}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.reviewLabel, { color: colors.text }]}>أو اكتب اسماً لمجلد جديد</Text>
              <TextInput
                value={reviewFolderDraft}
                onChangeText={(value) => { setReviewFolderDraft(value); setReviewError(""); }}
                placeholder="مثال: وصفات منزلية"
                placeholderTextColor={colors.muted}
                maxLength={48}
                style={[styles.reviewInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                textAlign="right"
              />
              {reviewError ? <Text style={[styles.reviewError, { color: colors.danger }]}>{reviewError}</Text> : null}
              <Pressable onPress={() => {
                const folderName = normalizeVideoFolderName(reviewFolderDraft);
                if (!folderName) { setReviewError("استخدم ١–٤٨ حرفاً أو رقماً أو مسافة أو _()- فقط."); return; }
                finishReview({ kind: "folder", folderName });
              }} style={[styles.reviewSubmit, { backgroundColor: colors.primary }]}>
                <Text style={[styles.reviewSubmitText, { color: colors.primaryText }]}>اعتماد المجلد والتعلّم</Text>
              </Pressable>
              <Text style={[styles.reviewBatchHint, { color: colors.muted }]}>يُحفظ اختيارك محلياً للتعلّم. يدخل الفيديو قائمة الانتظار؛ لن يُنشأ مجلد أو يبدأ النقل حتى تكتمل مجموعة من ٥ فيديوهات للفئة.</Text>
              <Pressable onPress={() => finishReview({ kind: "ignore" })} style={[styles.reviewIgnore, { borderColor: colors.border }]}>
                <Text style={[styles.reviewIgnoreText, { color: colors.text }]}>تجاهل هذا الفيديو وتعلّم القرار</Text>
              </Pressable>
              <Pressable onPress={() => { cancelRef.current = true; finishReview({ kind: "cancel" }); }} style={styles.reviewCancel}>
                <Text style={[styles.reviewCancelText, { color: colors.muted }]}>إلغاء الفرز دون قرار</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 30, gap: 15 },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  backButton: { width: 42, height: 42, borderWidth: 1, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  heading: { flex: 1, alignItems: "center", gap: 3 },
  kicker: { fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  title: { fontSize: 19, fontWeight: "800", writingDirection: "rtl" },
  folderBanner: { flexDirection: "row-reverse", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 19, padding: 13 },
  folderIcon: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  folderText: { flex: 1, alignItems: "flex-end", gap: 5 },
  smallLabel: { fontSize: 10, writingDirection: "rtl" },
  folderName: { fontSize: 14, fontWeight: "700", writingDirection: "rtl" },
  modelCard: { borderWidth: 1, borderRadius: 20, padding: 15, gap: 12 },
  modelHeading: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 9 },
  modelCopy: { flex: 1, alignItems: "flex-end", gap: 4 },
  modelTitle: { fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  modelHint: { fontSize: 10, lineHeight: 16, textAlign: "right", writingDirection: "rtl" },
  modelOptions: { flexDirection: "row-reverse", gap: 8 },
  modelOption: { flex: 1, minHeight: 43, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 5 },
  modelOptionText: { fontSize: 10, fontWeight: "700", writingDirection: "rtl" },
  modelProgressBlock: { gap: 6 },
  modelFooter: { fontSize: 9, lineHeight: 15, textAlign: "right", writingDirection: "rtl" },
  modelError: { fontSize: 10, lineHeight: 16, textAlign: "right", writingDirection: "rtl" },
  progressCard: { borderWidth: 1, borderRadius: 22, padding: 18, gap: 15 },
  progressTop: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  statBox: { alignItems: "flex-end", gap: 4 },
  statValue: { fontSize: 24, fontWeight: "800" },
  statSlash: { fontSize: 15, fontWeight: "600" },
  statLabel: { fontSize: 11, writingDirection: "rtl" },
  percentBadge: { borderRadius: 13, paddingHorizontal: 11, paddingVertical: 7 },
  percentText: { fontSize: 12, fontWeight: "800" },
  track: { height: 9, borderRadius: 10, overflow: "hidden" },
  fill: { height: 9, borderRadius: 10 },
  currentRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 22 },
  currentName: { flex: 1, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  modeCard: { borderWidth: 1, borderRadius: 20, padding: 15, gap: 13 },
  modeHead: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  modeIcon: { width: 39, height: 39, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  modeCopy: { flex: 1, alignItems: "flex-end", gap: 4 },
  modeTitle: { fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  modeHint: { fontSize: 10, writingDirection: "rtl" },
  segment: { flexDirection: "row-reverse", padding: 4, borderRadius: 14, gap: 4 },
  segmentOption: { flex: 1, minHeight: 39, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4, borderRadius: 11 },
  segmentText: { fontSize: 10, fontWeight: "700", writingDirection: "rtl" },
  actions: { flexDirection: "row-reverse", gap: 10 },
  pauseButton: { flex: 1, borderWidth: 1, borderRadius: 15, minHeight: 48, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8 },
  pauseText: { fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  cancelButton: { width: 104, borderRadius: 15, minHeight: 48, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6 },
  cancelText: { fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  resultCard: { borderWidth: 1, borderRadius: 20, padding: 18, alignItems: "center", gap: 10 },
  resultIcon: { width: 52, height: 52, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  resultTitle: { fontSize: 16, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  resultBody: { fontSize: 12, lineHeight: 20, textAlign: "center", writingDirection: "rtl" },
  metrics: { flexDirection: "row-reverse", gap: 9, width: "100%", marginTop: 5 },
  metric: { flex: 1, alignItems: "center", borderRadius: 13, padding: 11, gap: 4 },
  metricValue: { fontSize: 18, fontWeight: "800" },
  metricLabel: { fontSize: 10, writingDirection: "rtl" },
  footerActions: { gap: 9 },
  primaryAction: { minHeight: 48, borderRadius: 15, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8 },
  primaryActionText: { fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  secondaryAction: { minHeight: 46, borderWidth: 1, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  secondaryActionText: { fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  footnote: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 9, borderWidth: 1, borderRadius: 15, padding: 12, marginTop: 2 },
  footnoteText: { flex: 1, fontSize: 11, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
  reviewBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.66)", justifyContent: "center", padding: 14 },
  reviewCard: { maxHeight: "94%", borderWidth: 1, borderRadius: 22, overflow: "hidden" },
  reviewContent: { padding: 17, gap: 11 },
  reviewTitle: { textAlign: "right", writingDirection: "rtl", fontSize: 17, fontWeight: "800" },
  reviewHint: { textAlign: "right", writingDirection: "rtl", fontSize: 11, lineHeight: 18 },
  reviewVideo: { width: "100%", height: 185, borderRadius: 13, backgroundColor: "#000" },
  reviewFilename: { textAlign: "right", writingDirection: "rtl", fontSize: 11, fontWeight: "700" },
  reviewTextBlock: { borderRadius: 13, padding: 10, gap: 5 },
  reviewLabel: { textAlign: "right", writingDirection: "rtl", fontSize: 11, fontWeight: "800" },
  reviewBody: { textAlign: "right", writingDirection: "rtl", fontSize: 11, lineHeight: 18 },
  reviewCategories: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7 },
  reviewCategory: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  reviewCategoryText: { textAlign: "right", writingDirection: "rtl", fontSize: 10, fontWeight: "700" },
  reviewInput: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 12, writingDirection: "rtl" },
  reviewError: { textAlign: "right", writingDirection: "rtl", fontSize: 10 },
  reviewSubmit: { minHeight: 44, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  reviewSubmitText: { fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  reviewBatchHint: { textAlign: "right", writingDirection: "rtl", fontSize: 10, lineHeight: 17 },
  reviewIgnore: { minHeight: 43, borderWidth: 1, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  reviewIgnoreText: { fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  reviewCancel: { minHeight: 37, alignItems: "center", justifyContent: "center" },
  reviewCancelText: { fontSize: 11, writingDirection: "rtl" },
});
