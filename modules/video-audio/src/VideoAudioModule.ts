import { requireNativeModule } from "expo";

export type AudioLanguage = "arabic" | "english";

export type AudioModelStatus = Record<AudioLanguage, boolean>;

export type AudioModelDownloadProgress = {
  downloading: boolean;
  bytesDownloaded: number;
  totalBytes: number;
};

export type SpeechTranscript = {
  language: AudioLanguage;
  text: string;
  confidence: number;
};

export type StoredBatchCandidate = {
  videoId: string;
  category: string;
  confidence: number;
};

export type CachedVideoAnalysis = {
  videoId: string;
  fileSizeBytes: number;
  modifiedTimeMs: number;
  modelFingerprint: string;
  speechText: string;
  extractedText: string;
  category: string;
  confidence: number;
  reason: string;
  frameSimilarity: number;
  analyzedAtMs: number;
};

export type StoredLearningDecision = {
  ruleId: string;
  keywords: string[];
  targetType: "folder" | "ignore";
  targetName: string;
  createdAtMs: number;
};

export type VideoAudioNativeModule = {
  getModelStatus(): Promise<AudioModelStatus>;
  getDownloadProgress(language: AudioLanguage): Promise<AudioModelDownloadProgress>;
  downloadModel(language: AudioLanguage): Promise<{ installed: boolean }>;
  transcribeVideo(uri: string, languagesJson: string, maxSeconds: number): Promise<SpeechTranscript[]>;
  getCachedAnalysis(
    videoId: string,
    fileSizeBytes: number,
    modifiedTimeMs: number,
    modelFingerprint: string,
  ): Promise<CachedVideoAnalysis | null>;
  getBatchCandidates(): Promise<StoredBatchCandidate[]>;
  setBatchState(videoIdsJson: string, state: "waiting" | "ready" | "moved" | "ignored" | "stale"): Promise<boolean>;
  getLearningDecisions(): Promise<StoredLearningDecision[]>;
  saveLearningDecision(decisionJson: string): Promise<boolean>;
  saveCachedAnalysis(recordJson: string): Promise<boolean>;
  deleteCachedAnalysis(videoId: string): Promise<boolean>;
};

export function getVideoAudioModule(): VideoAudioNativeModule {
  return requireNativeModule<VideoAudioNativeModule>("VideoAudio");
}
