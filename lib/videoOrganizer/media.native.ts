import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { Platform } from "react-native";
import { getVideoMoverModule } from "../../modules/video-mover/src/VideoMoverModule";

import { isVideoMediaType } from "./classification";
import { getSortedVideoFolderPath } from "./folder-names";
import { assertExactVideoSnapshot, assertSafeDestinationPath, type VideoMoveDestinationKind } from "./move-contract";
import { moveAfterPersistingIntent } from "./move-intent";
import { choosePendingMoveRecovery } from "./pending-move-contract";
import { chooseUndoAction } from "./undo-contract";
import { addVideoFileSize } from "./video-folder-size";
import { isAndroidMediaLibrarySupported } from "./android-media-compat";
import type { MovedVideo, VideoAsset, VideoFolder } from "./types";

type MediaStoreSnapshot = {
  id: string;
  filename: string;
  relativePath: string;
  fileSizeBytes: number;
  mediaType: "video";
};

type NativeVideoMover = {
  getVideoSnapshot(id: string): Promise<MediaStoreSnapshot>;
  moveVideo(
    id: string,
    expectedSize: number,
    expectedPath: string,
    destinationPath: string,
    destinationKind: VideoMoveDestinationKind,
  ): Promise<MediaStoreSnapshot>;
};

const PAGE_SIZE = 200;
export interface VideoPermissionState {
  granted: boolean;
  canAskAgain: boolean;
  librarySupported: boolean;
}

function nativeMover(): NativeVideoMover {
  if (Platform.OS !== "android") throw new Error("حركة MediaStore متاحة على Android فقط.");
  return getVideoMoverModule();
}

export async function getVideoPermissionState(): Promise<VideoPermissionState> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) {
    return { granted: false, canAskAgain: false, librarySupported: false };
  }
  const permission = await MediaLibrary.getPermissionsAsync(false, ["video"]);
  return { granted: permission.granted, canAskAgain: permission.canAskAgain, librarySupported: true };
}

export async function requestVideoPermission(): Promise<boolean> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) return false;
  const permission = await MediaLibrary.requestPermissionsAsync(false, ["video"]);
  return permission.granted;
}

export async function listVideoFolders(): Promise<VideoFolder[]> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) return [];
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  const namesById = new Map(albums.map((album) => [album.id, album.title]));
  const assets = await getAllVideoAssets();
  const grouped = new Map<string, { name: string; count: number; totalSizeBytes: number; sizeComplete: boolean }>();

  for (const asset of assets) {
    if (!isVideoMediaType(asset.mediaType)) continue;
    const id = asset.albumId ?? "video-root";
    const name = namesById.get(id) ?? (id === "video-root" ? "فيديوهات أخرى" : "مجلد فيديو");
    const fileSizeBytes = await getVideoFileSize(asset.uri);
    const current = grouped.get(id) ?? { name, count: 0, totalSizeBytes: 0, sizeComplete: true };
    const size = addVideoFileSize(current, fileSizeBytes);
    grouped.set(id, { name: current.name, count: current.count + 1, ...size });
  }

  return [...grouped.entries()]
    .map(([id, value]) => ({
      id,
      name: value.name,
      videoCount: value.count,
      totalSizeBytes: value.totalSizeBytes,
      sizeComplete: value.sizeComplete,
    }))
    .filter((folder) => folder.videoCount > 0)
    .sort((a, b) => b.videoCount - a.videoCount || a.name.localeCompare(b.name, "ar"));
}

export async function getVideosForFolder(folderId: string): Promise<VideoAsset[]> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) return [];
  const nativeAssets = await getAllVideoAssets(folderId === "video-root" ? undefined : folderId);
  const videos = nativeAssets.filter((asset) => isVideoMediaType(asset.mediaType));
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  const namesById = new Map(albums.map((album) => [album.id, album.title]));
  const result: VideoAsset[] = [];

  for (const asset of videos) {
    if (folderId === "video-root" && asset.albumId) continue;
    if (folderId !== "video-root" && asset.albumId !== folderId) continue;
    const metadata = await getVideoFileMetadata(asset.uri);
    result.push({
      id: asset.id,
      filename: asset.filename,
      uri: asset.uri,
      mediaType: "video",
      durationSeconds: asset.duration,
      fileSizeBytes: metadata.fileSizeBytes ?? 0,
      modifiedTimeMs: metadata.modifiedTimeMs,
      albumId: asset.albumId ?? null,
      albumName: asset.albumId ? namesById.get(asset.albumId) ?? "مجلد فيديو" : "فيديوهات أخرى",
    });
  }
  return result;
}

export async function getVideosByIds(videoIds: string[]): Promise<VideoAsset[]> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version) || videoIds.length === 0) return [];
  const requested = new Set(videoIds);
  const nativeAssets = await getAllVideoAssets();
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  const namesById = new Map(albums.map((album) => [album.id, album.title]));
  const matches = nativeAssets.filter((asset) => requested.has(asset.id) && isVideoMediaType(asset.mediaType));
  const result: VideoAsset[] = [];
  for (const asset of matches) {
    const metadata = await getVideoFileMetadata(asset.uri);
    result.push({
      id: asset.id,
      filename: asset.filename,
      uri: asset.uri,
      mediaType: "video",
      durationSeconds: asset.duration,
      fileSizeBytes: metadata.fileSizeBytes ?? 0,
      modifiedTimeMs: metadata.modifiedTimeMs,
      albumId: asset.albumId ?? null,
      albumName: asset.albumId ? namesById.get(asset.albumId) ?? "مجلد فيديو" : "فيديوهات أخرى",
    });
  }
  return result;
}

export async function getVideoRelativePath(videoId: string): Promise<string> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) throw new Error("يتطلب فحص مسار الفيديو Android 11 أو أحدث.");
  return (await nativeMover().getVideoSnapshot(videoId)).relativePath;
}

export async function moveVideoToCategory(
  video: VideoAsset,
  category: string,
  onPrepared: (pending: MovedVideo) => Promise<void>,
): Promise<MovedVideo> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) throw new Error("يتطلب النقل الآمن Android 11 أو أحدث.");
  if (video.mediaType !== "video") throw new Error("تم رفض أصل غير فيديو.");

  const snapshot = await nativeMover().getVideoSnapshot(video.id);
  assertExactVideoSnapshot(snapshot, { id: video.id, fileSizeBytes: snapshot.fileSizeBytes, relativePath: snapshot.relativePath });
  if (video.fileSizeBytes > 0 && snapshot.fileSizeBytes !== video.fileSizeBytes) {
    throw new Error("تغيّر حجم الفيديو منذ الفهرسة؛ أُلغيت الحركة لحماية الأصل.");
  }
  // Android MediaProvider does not guarantee moving an item back into the storage root.
  // Keep root-level videos untouched rather than creating a move that cannot be safely undone.
  assertSafeDestinationPath(snapshot.relativePath, "restore");
  const toRelativePath = getSortedVideoFolderPath(category);
  assertSafeDestinationPath(toRelativePath, "category");
  if (snapshot.relativePath === toRelativePath) throw new Error("الفيديو موجود مسبقاً في مجلد هذه الفئة.");

  const pending: MovedVideo = {
    videoId: snapshot.id,
    filename: snapshot.filename,
    fromAlbumId: video.albumId,
    category,
    fromRelativePath: snapshot.relativePath,
    toRelativePath,
    fileSizeBytes: snapshot.fileSizeBytes,
    state: "pending",
  };
  const result = await moveAfterPersistingIntent(
    () => onPrepared(pending),
    () => nativeMover().moveVideo(snapshot.id, snapshot.fileSizeBytes, snapshot.relativePath, toRelativePath, "category"),
  );
  assertExactVideoSnapshot(result, { id: snapshot.id, fileSizeBytes: snapshot.fileSizeBytes, relativePath: toRelativePath });
  return { ...pending, state: "moved" };
}

export async function resolvePendingVideoMove(pending: MovedVideo): Promise<MovedVideo> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) throw new Error("يتطلب استئناف النقل Android 11 أو أحدث.");
  if (pending.state !== "pending") throw new Error("هذه الحركة ليست نية معلقة.");
  if (!Number.isSafeInteger(pending.fileSizeBytes) || pending.fileSizeBytes <= 0) {
    throw new Error("حجم الفيديو المسجل غير صالح؛ بقيت النية دون تغيير.");
  }
  let expectedCategoryPath: string;
  try {
    expectedCategoryPath = getSortedVideoFolderPath(pending.category);
  } catch {
    throw new Error("وجهة النية ليست مجلداً آمناً؛ بقيت النية دون تغيير.");
  }
  if (pending.toRelativePath !== expectedCategoryPath) {
    throw new Error("وجهة النية لا تطابق فئتها المسجلة؛ بقيت النية دون تغيير.");
  }
  assertSafeDestinationPath(pending.fromRelativePath, "restore");
  assertSafeDestinationPath(pending.toRelativePath, "category");

  const module = nativeMover();
  const current = await module.getVideoSnapshot(pending.videoId);
  const action = choosePendingMoveRecovery(current, pending);
  if (action === "confirm-moved") return { ...pending, state: "moved" };

  const result = await module.moveVideo(
    pending.videoId,
    pending.fileSizeBytes,
    pending.fromRelativePath,
    pending.toRelativePath,
    "category",
  );
  assertExactVideoSnapshot(result, {
    id: pending.videoId,
    fileSizeBytes: pending.fileSizeBytes,
    relativePath: pending.toRelativePath,
  });
  return { ...pending, state: "moved" };
}

export async function undoMovedVideo(moved: MovedVideo): Promise<void> {
  if (!isAndroidMediaLibrarySupported(Platform.OS, Platform.Version)) throw new Error("يتطلب التراجع Android 11 أو أحدث.");
  if (typeof moved.fromRelativePath !== "string" || !moved.toRelativePath || !Number.isSafeInteger(moved.fileSizeBytes) || moved.fileSizeBytes <= 0) {
    throw new Error("بيانات المسار أو الحجم غير متوفرة في سجل قديم؛ لم يُجر أي تعديل.");
  }

  const module = nativeMover();
  const current = await module.getVideoSnapshot(moved.videoId);
  if (chooseUndoAction(current, moved) === "already-restored") return;
  assertSafeDestinationPath(moved.fromRelativePath, "restore");
  const result = await module.moveVideo(current.id, moved.fileSizeBytes, moved.toRelativePath, moved.fromRelativePath, "restore");
  assertExactVideoSnapshot(result, { id: moved.videoId, fileSizeBytes: moved.fileSizeBytes, relativePath: moved.fromRelativePath });
}

async function getAllVideoAssets(albumId?: string): Promise<MediaLibrary.Asset[]> {
  const all: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  let hasNextPage = true;
  while (hasNextPage) {
    const page = await MediaLibrary.getAssetsAsync({
      first: PAGE_SIZE,
      after,
      album: albumId,
      mediaType: MediaLibrary.MediaType.video,
      sortBy: [MediaLibrary.SortBy.creationTime],
      resolveWithFullInfo: false,
    });
    all.push(...page.assets.filter((asset) => isVideoMediaType(asset.mediaType)));
    after = page.endCursor;
    hasNextPage = page.hasNextPage;
  }
  return all;
}

async function getVideoFileSize(uri: string): Promise<number | null> {
  try {
    const file = await FileSystem.getInfoAsync(uri);
    if (!file.exists || !("size" in file) || typeof file.size !== "number" || !Number.isSafeInteger(file.size) || file.size < 0) {
      return null;
    }
    return file.size;
  } catch {
    return null;
  }
}

async function getVideoFileMetadata(uri: string): Promise<{ fileSizeBytes: number | null; modifiedTimeMs: number }> {
  try {
    const file = await FileSystem.getInfoAsync(uri);
    const fileSizeBytes = file.exists && "size" in file && typeof file.size === "number" && Number.isSafeInteger(file.size) && file.size >= 0
      ? file.size
      : null;
    const modifiedTimeMs = file.exists && "modificationTime" in file && typeof file.modificationTime === "number" && Number.isFinite(file.modificationTime)
      ? Math.round(file.modificationTime * 1000)
      : 0;
    return { fileSizeBytes, modifiedTimeMs };
  } catch {
    return { fileSizeBytes: null, modifiedTimeMs: 0 };
  }
}
