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
  albumId: string | null;
  albumName: string;
}

export interface VideoFolder {
  id: string;
  name: string;
  videoCount: number;
  totalSizeBytes: number;
}

export interface ClassificationResult {
  category: VideoCategory | null;
  confidence: number;
  reason: string;
  frameSimilarity: number;
  extractedText: string;
}

export interface MovedVideo {
  videoId: string;
  filename: string;
  fromAlbumId: string | null;
  toAlbumId: string;
  category: VideoCategory;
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
