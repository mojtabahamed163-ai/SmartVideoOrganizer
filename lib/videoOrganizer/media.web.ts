import type { MovedVideo, VideoAsset, VideoCategory, VideoFolder } from "./types";

export interface VideoPermissionState {
  granted: boolean;
  canAskAgain: boolean;
  videoOnlySupported: boolean;
}

export async function getVideoPermissionState(): Promise<VideoPermissionState> {
  return { granted: false, canAskAgain: false, videoOnlySupported: false };
}

export async function requestVideoPermission(): Promise<boolean> {
  return false;
}

export async function listVideoFolders(): Promise<VideoFolder[]> {
  return [];
}

export async function getVideosForFolder(_folderId: string): Promise<VideoAsset[]> {
  return [];
}

export async function moveVideoToCategory(
  _video: VideoAsset,
  _category: VideoCategory,
  _onPrepared: (pending: MovedVideo) => Promise<void>,
): Promise<MovedVideo> {
  throw new Error("مكتبة فيديوهات الهاتف غير متاحة في معاينة الويب.");
}

export async function undoMovedVideo(_moved: MovedVideo): Promise<void> {
  throw new Error("التراجع عن ملفات الهاتف غير متاح في معاينة الويب.");
}
