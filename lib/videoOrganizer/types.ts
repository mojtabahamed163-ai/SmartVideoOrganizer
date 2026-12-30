export const VIDEO_CATEGORIES = [
  "تكنولوجيا وأجهزة ذكية",
  "تصوير ومونتاج",
  "ألعاب",
  "أفلام ومسلسلات",
  "تطوير الذات ونصائح",
  "خلفيات وموسيقى",
] as const;

export type VideoCategory = (typeof VIDEO_CATEGORIES)[number];

export interface VideoAsset {
  id: string;
  filename: string;
  uri: string;
  mediaType: "video";
  durationSeconds: number;
  fileSizeBytes: number;
  modifiedTimeMs?: number;
  albumId: string | null;
  albumName: string;
}

export interface VideoFolder {
  id: string;
  name: string;
  videoCount: number;
  totalSizeBytes: number;
  sizeComplete: boolean;
}

export interface ClassificationResult {
  category: VideoCategory | null;
  confidence: number;
  reason: string;
  frameSimilarity: number;
  extractedText: string;
  speechText: string;
}

export interface MovedVideo {
  videoId: string;
  filename: string;
  fromAlbumId: string | null;
  category: VideoCategory;
  fromRelativePath: string;
  toRelativePath: string;
  fileSizeBytes: number;
  state?: "pending" | "moved";
  /** Absent in pre-Move history v1; such entries are retained but cannot be undone safely. */
  legacyToAlbumId?: string;
}

export interface SortHistoryEntry {
  id: string;
  folderName: string;
  startedAt: string;
  processed: number;
  moved: MovedVideo[];
  categories: Partial<Record<VideoCategory, number>>;
  cancelled: boolean;
}
