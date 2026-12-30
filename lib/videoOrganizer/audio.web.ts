import type { AudioLanguage, AudioModelDownloadProgress, AudioModelStatus, CachedVideoAnalysis, SpeechTranscript, StoredBatchCandidate } from "../../modules/video-audio/src/VideoAudioModule";

export function getAudioModelStatus(): Promise<AudioModelStatus> {
  return Promise.resolve({ arabic: false, english: false });
}

export function getAudioModelDownloadProgress(_language: AudioLanguage): Promise<AudioModelDownloadProgress> {
  return Promise.resolve({ downloading: false, bytesDownloaded: 0, totalBytes: 0 });
}

export function downloadAudioModel(_language: AudioLanguage): Promise<void> {
  return Promise.reject(new Error("تنزيل نماذج الكلام المحلي متاح في تطبيق Android فقط."));
}

export function transcribeVideoAudio(_uri: string, _languages: AudioLanguage[], _maxSeconds = 20): Promise<SpeechTranscript[]> {
  return Promise.resolve([]);
}

export function getCachedVideoAnalysis(
  _videoId: string,
  _fileSizeBytes: number,
  _modifiedTimeMs: number,
  _modelFingerprint: string,
): Promise<CachedVideoAnalysis | null> {
  return Promise.resolve(null);
}

export function getStoredBatchCandidates(): Promise<StoredBatchCandidate[]> {
  return Promise.resolve([]);
}

export function updateStoredBatchState(
  _videoIds: string[],
  _state: "waiting" | "ready" | "moved" | "ignored" | "stale",
): Promise<boolean> {
  return Promise.resolve(false);
}

export function saveCachedVideoAnalysis(
  _videoId: string,
  _fileSizeBytes: number,
  _modifiedTimeMs: number,
  _modelFingerprint: string,
  _speechText: string,
  _extractedText: string,
  _category: string | null,
  _confidence: number,
  _reason: string,
  _frameSimilarity: number,
): Promise<boolean> {
  return Promise.resolve(false);
}

export function removeCachedVideoAnalysis(_videoId: string): Promise<boolean> {
  return Promise.resolve(false);
}
