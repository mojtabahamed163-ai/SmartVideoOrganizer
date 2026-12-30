export interface VideoFolderSizeSummary {
  totalSizeBytes: number;
  sizeComplete: boolean;
}

export function addVideoFileSize(
  summary: VideoFolderSizeSummary,
  fileSizeBytes: number | null,
): VideoFolderSizeSummary {
  if (fileSizeBytes === null || !Number.isSafeInteger(fileSizeBytes) || fileSizeBytes < 0) {
    return { ...summary, sizeComplete: false };
  }

  return {
    totalSizeBytes: summary.totalSizeBytes + fileSizeBytes,
    sizeComplete: summary.sizeComplete,
  };
}
