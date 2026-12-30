import * as FileSystem from "expo-file-system/legacy";
import * as VideoThumbnails from "expo-video-thumbnails";

import { getAudioModelStatus, getCachedVideoAnalysis, getLearnedDecisions, saveCachedVideoAnalysis, saveLearnedDecision, transcribeVideoAudio } from "./audio";
import { classifyVideoContent } from "./classification";
import { isSafeVideoFolderName } from "./folder-names";
import {
  applyLearnedDecision,
  applyReviewDecision,
  extractLearningKeywords,
  matchLearnedDecision,
  shouldRequestHumanReview,
  type HumanReviewHandler,
  type LearnedDecision,
} from "./learning";
import { compareVideoFrames } from "./similarity.native";
import { recognizeVideoFrameText } from "./ocr.native";
import type { ClassificationResult, VideoAsset } from "./types";

export type ProcessingMode = "fast" | "battery";

const SPEECH_ANALYSIS_VERSION = "vosk-0.3.75-first20s-v1";

function getModifiedTimeMs(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return value < 10_000_000_000 ? Math.round(value * 1000) : Math.round(value);
}

function transcriptLanguageScore(language: "arabic" | "english", text: string, confidence: number): number {
  if (!text.trim()) return 0;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  if (letters.length === 0) return 0;
  const expected = language === "arabic" ? (text.match(/[\u0600-\u06FF]/g) ?? []).length : (text.match(/[A-Za-z]/g) ?? []).length;
  return Math.max(0, Math.min(1, confidence)) * 0.55 + (expected / letters.length) * 0.45;
}

function selectTranscript(
  transcripts: Array<{ language: "arabic" | "english"; text: string; confidence: number }>,
): string {
  return transcripts
    .map((transcript) => ({ ...transcript, score: transcriptLanguageScore(transcript.language, transcript.text, transcript.confidence) }))
    .sort((first, second) => second.score - first.score)[0]?.text ?? "";
}

export async function analyzeVideoLocally(
  video: VideoAsset,
  mode: ProcessingMode = "fast",
  requestReview?: HumanReviewHandler,
): Promise<ClassificationResult | null> {
  if (video.mediaType !== "video") throw new Error("تم رفض أصل غير فيديو.");

  const quality = mode === "battery" ? 0.28 : 0.55;
  let fileSizeBytes = video.fileSizeBytes;
  let modifiedTimeMs = getModifiedTimeMs(video.modifiedTimeMs);
  try {
    const info = await FileSystem.getInfoAsync(video.uri);
    if (info.exists && "size" in info && typeof info.size === "number" && info.size > 0) fileSizeBytes = info.size;
    if (info.exists && "modificationTime" in info && typeof info.modificationTime === "number") {
      modifiedTimeMs = getModifiedTimeMs(info.modificationTime);
    }
  } catch {
    // MediaStore ID + the indexed size still provides a stable local cache signature when stat is unavailable.
  }

  const modelStatus = await getAudioModelStatus();
  const languages = (Object.entries(modelStatus).filter(([, installed]) => installed).map(([language]) => language)) as Array<"arabic" | "english">;
  const modelFingerprint = `${SPEECH_ANALYSIS_VERSION}:${languages.length > 0 ? languages.join("+") : "ocr-only"}`;
  try {
    const cached = await getCachedVideoAnalysis(video.id, fileSizeBytes, modifiedTimeMs, modelFingerprint);
    if (cached) {
      const cachedCategory = cached.category && isSafeVideoFolderName(cached.category) ? cached.category : null;
      const cachedResult: ClassificationResult = {
        category: cachedCategory,
        confidence: cached.confidence,
        reason: cached.reason,
        frameSimilarity: cached.frameSimilarity,
        extractedText: cached.extractedText,
        speechText: cached.speechText,
      };
      return await resolveUncertainResult(video, cachedResult, fileSizeBytes, modifiedTimeMs, modelFingerprint, requestReview);
    }
  } catch {
    // Cache failures must not prevent a local analysis of the selected video.
  }

  const first = await VideoThumbnails.getThumbnailAsync(video.uri, { time: 0, quality });
  const midpointMs = Math.max(0, Math.floor((video.durationSeconds * 1000) / 2));
  let midpoint = first;
  try {
    midpoint = await VideoThumbnails.getThumbnailAsync(video.uri, { time: midpointMs, quality });
    const similarity = await compareVideoFrames(first.uri, midpoint.uri);
    const [firstText, midpointText] = await Promise.all([
      recognizeVideoFrameText(first.uri),
      recognizeVideoFrameText(midpoint.uri),
    ]);
    const extractedText = `${firstText}\n${midpointText}`;
    const transcripts = languages.length > 0 ? await transcribeVideoAudio(video.uri, languages, 20) : [];
    const speechText = selectTranscript(transcripts);
    const result = classifyVideoContent(extractedText, similarity, speechText);
    const resolved = await resolveUncertainResult(video, result, fileSizeBytes, modifiedTimeMs, modelFingerprint, requestReview);
    if (resolved) await cacheAnalysisBestEffort(video, resolved, fileSizeBytes, modifiedTimeMs, modelFingerprint);
    return resolved;
  } finally {
    await Promise.all(
      [...new Set([first.uri, midpoint.uri])].map((uri) =>
        FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined),
      ),
    );
  }
}

async function resolveUncertainResult(
  video: VideoAsset,
  result: ClassificationResult,
  fileSizeBytes: number,
  modifiedTimeMs: number,
  modelFingerprint: string,
  requestReview?: HumanReviewHandler,
): Promise<ClassificationResult | null> {
  if (!shouldRequestHumanReview(result)) return result;

  let learnedDecision: LearnedDecision | null = null;
  try {
    learnedDecision = matchLearnedDecision(`${result.extractedText}\n${result.speechText}`, await getLearnedDecisions());
  } catch {
    // A database read failure must not block a fresh user choice or a safe no-move result.
  }
  if (learnedDecision) {
    const resolved = applyLearnedDecision(result, learnedDecision);
    await persistReviewedResult(video, resolved, fileSizeBytes, modifiedTimeMs, modelFingerprint);
    return resolved;
  }

  if (!requestReview) return result;
  const decision = await requestReview({ video, result });
  if (decision.kind === "cancel") return null;

  const keywords = extractLearningKeywords(`${result.extractedText}\n${result.speechText}`);
  if (keywords.length < 2) return result;
  const targetType = decision.kind === "ignore" ? "ignore" : "folder";
  const targetName = decision.kind === "folder" ? decision.folderName : "";
  try {
    const saved = await saveLearnedDecision({ keywords, targetType, targetName });
    if (!saved) throw new Error("لم يؤكد مخزن الجهاز حفظ القرار.");
  } catch {
    throw new Error("تعذر حفظ قرارك محلياً؛ أُبقي الفيديو مكانه ولم يُنقل.");
  }

  const resolved = applyReviewDecision(result, decision);
  await persistReviewedResult(video, resolved, fileSizeBytes, modifiedTimeMs, modelFingerprint);
  return resolved;
}

async function persistReviewedResult(
  video: VideoAsset,
  result: ClassificationResult,
  fileSizeBytes: number,
  modifiedTimeMs: number,
  modelFingerprint: string,
): Promise<void> {
  try {
    const saved = await saveCachedVideoAnalysis(
      video.id,
      fileSizeBytes,
      modifiedTimeMs,
      modelFingerprint,
      result.speechText,
      result.extractedText,
      result.category,
      result.confidence,
      result.reason,
      result.frameSimilarity,
    );
    if (!saved) throw new Error("لم يؤكد مخزن الجهاز حفظ النتيجة.");
  } catch {
    throw new Error("تعذر حفظ نتيجة القرار محلياً؛ أُبقي الفيديو مكانه ولم يُنقل.");
  }
}

async function cacheAnalysisBestEffort(
  video: VideoAsset,
  result: ClassificationResult,
  fileSizeBytes: number,
  modifiedTimeMs: number,
  modelFingerprint: string,
): Promise<void> {
  try {
    await saveCachedVideoAnalysis(
      video.id,
      fileSizeBytes,
      modifiedTimeMs,
      modelFingerprint,
      result.speechText,
      result.extractedText,
      result.category,
      result.confidence,
      result.reason,
      result.frameSimilarity,
    );
  } catch {
    // Without a durable cache entry the Room batch queue cannot move this file.
  }
}
