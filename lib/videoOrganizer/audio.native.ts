import { Platform } from "react-native";

import { getVideoAudioModule, type AudioLanguage, type AudioModelDownloadProgress, type AudioModelStatus, type CachedVideoAnalysis, type SpeechTranscript, type StoredBatchCandidate, type StoredLearningDecision } from "../../modules/video-audio/src/VideoAudioModule";
import type { LearnedDecision } from "./learning";

function nativeAudioModule() {
  if (Platform.OS !== "android") throw new Error("تحليل الصوت المحلي متاح في تطبيق Android فقط.");
  return getVideoAudioModule();
}

export function getAudioModelStatus(): Promise<AudioModelStatus> {
  return nativeAudioModule().getModelStatus();
}

export function getAudioModelDownloadProgress(language: AudioLanguage): Promise<AudioModelDownloadProgress> {
  return nativeAudioModule().getDownloadProgress(language);
}

export async function downloadAudioModel(language: AudioLanguage): Promise<void> {
  const result = await nativeAudioModule().downloadModel(language);
  if (!result.installed) throw new Error("لم يكتمل تثبيت نموذج الكلام على الجهاز.");
}

export function transcribeVideoAudio(uri: string, languages: AudioLanguage[], maxSeconds = 20): Promise<SpeechTranscript[]> {
  if (languages.length === 0) return Promise.resolve([]);
  return nativeAudioModule().transcribeVideo(uri, JSON.stringify(languages), Math.min(maxSeconds, 20));
}

export function getCachedVideoAnalysis(
  videoId: string,
  fileSizeBytes: number,
  modifiedTimeMs: number,
  modelFingerprint: string,
): Promise<CachedVideoAnalysis | null> {
  return nativeAudioModule().getCachedAnalysis(videoId, fileSizeBytes, modifiedTimeMs, modelFingerprint);
}

export function getStoredBatchCandidates(): Promise<StoredBatchCandidate[]> {
  return nativeAudioModule().getBatchCandidates();
}

export function getLearnedDecisions(): Promise<LearnedDecision[]> {
  return nativeAudioModule().getLearningDecisions();
}

export function saveLearnedDecision(
  decision: Omit<LearnedDecision, "ruleId" | "createdAtMs">,
): Promise<boolean> {
  const stored: Omit<StoredLearningDecision, "ruleId" | "createdAtMs"> = decision;
  return nativeAudioModule().saveLearningDecision(JSON.stringify(stored));
}

export function updateStoredBatchState(
  videoIds: string[],
  state: "waiting" | "ready" | "moved" | "ignored" | "stale",
): Promise<boolean> {
  return nativeAudioModule().setBatchState(JSON.stringify(videoIds), state);
}

export function saveCachedVideoAnalysis(
  videoId: string,
  fileSizeBytes: number,
  modifiedTimeMs: number,
  modelFingerprint: string,
  speechText: string,
  extractedText: string,
  category: string | null,
  confidence: number,
  reason: string,
  frameSimilarity: number,
): Promise<boolean> {
  return nativeAudioModule().saveCachedAnalysis(JSON.stringify({
    videoId,
    fileSizeBytes,
    modifiedTimeMs,
    modelFingerprint,
    speechText,
    extractedText,
    category: category ?? "",
    confidence,
    reason,
    frameSimilarity,
  }));
}

export function removeCachedVideoAnalysis(videoId: string): Promise<boolean> {
  return nativeAudioModule().deleteCachedAnalysis(videoId);
}
