import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library/legacy";
import { Platform } from "react-native";

import { isVideoMediaType } from "./classification";
import type { MovedVideo, VideoAsset, VideoCategory, VideoFolder } from "./types";

const PAGE_SIZE = 200;
const SORTED_ALBUM_PREFIX = "فيديوهات_مرتبة - ";

export interface VideoPermissionState {
  granted: boolean;
  canAskAgain: boolean;
  videoOnlySupported: boolean;
}

export async function getVideoPermissionState(): Promise<VideoPermissionState> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) {
    return { granted: false, canAskAgain: false, videoOnlySupported: false };
  }
  const permission = await MediaLibrary.getPermissionsAsync(false, ["video"]);
  return { granted: permission.granted, canAskAgain: permission.canAskAgain, videoOnlySupported: true };
}

export async function requestVideoPermission(): Promise<boolean> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return false;
  const permission = await MediaLibrary.requestPermissionsAsync(false, ["video"]);
  return permission.granted;
}

export async function listVideoFolders(): Promise<VideoFolder[]> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return [];
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  const namesById = new Map(albums.map((album) => [album.id, album.title]));
  const assets = await getAllVideoAssets();
  const grouped = new Map<string, { name: string; count: number; bytes: number }>();

  for (const asset of assets) {
    if (!isVideoMediaType(asset.mediaType)) continue;
    const id = asset.albumId ?? "video-root";
    const name = namesById.get(id) ?? (id === "video-root" ? "فيديوهات أخرى" : "مجلد فيديو");
    const fileSize = await getVideoFileSize(asset.uri);
    const current = grouped.get(id) ?? { name, count: 0, bytes: 0 };
    current.count += 1;
    current.bytes += fileSize;
    grouped.set(id, current);
  }

  return [...grouped.entries()]
    .map(([id, value]) => ({ id, name: value.name, videoCount: value.count, totalSizeBytes: value.bytes }))
    .filter((folder) => folder.videoCount > 0)
    .sort((a, b) => b.videoCount - a.videoCount || a.name.localeCompare(b.name, "ar"));
}

export async function getVideosForFolder(folderId: string): Promise<VideoAsset[]> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) return [];
  const nativeAssets = await getAllVideoAssets(folderId === "video-root" ? undefined : folderId);
  const videos = nativeAssets.filter((asset) => isVideoMediaType(asset.mediaType));
  const albums = await MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false });
  const namesById = new Map(albums.map((album) => [album.id, album.title]));
  const result: VideoAsset[] = [];

  for (const asset of videos) {
    if (folderId === "video-root" && asset.albumId) continue;
    if (folderId !== "video-root" && asset.albumId !== folderId) continue;
    result.push({
      id: asset.id,
      filename: asset.filename,
      uri: asset.uri,
      mediaType: "video",
      durationSeconds: asset.duration,
      fileSizeBytes: await getVideoFileSize(asset.uri),
      albumId: asset.albumId ?? null,
      albumName: asset.albumId ? namesById.get(asset.albumId) ?? "مجلد فيديو" : "فيديوهات أخرى",
    });
  }
  return result;
}

export async function moveVideoToCategory(video: VideoAsset, category: VideoCategory): Promise<MovedVideo> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) throw new Error("يتطلب العزل الصارم للإذن Android 13 أو أحدث.");
  if (video.mediaType !== "video") throw new Error("تم رفض أصل غير فيديو.");

  const targetName = `${SORTED_ALBUM_PREFIX}${category}`;
  let targetAlbum: MediaLibrary.Album | null = null;
  try {
    targetAlbum = await MediaLibrary.getAlbumAsync(targetName);
  } catch {
    targetAlbum = null;
  }

  if (targetAlbum) await MediaLibrary.addAssetsToAlbumAsync(video.id, targetAlbum.id, false);
  else targetAlbum = await MediaLibrary.createAlbumAsync(targetName, video.id, false);

  return {
    videoId: video.id,
    filename: video.filename,
    fromAlbumId: video.albumId,
    toAlbumId: targetAlbum.id,
    category,
  };
}

export async function undoMovedVideo(moved: MovedVideo): Promise<void> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 33) throw new Error("يتطلب التراجع Android 13 أو أحدث.");
  const restored = moved.fromAlbumId
    ? await MediaLibrary.addAssetsToAlbumAsync(moved.videoId, moved.fromAlbumId, false)
    : await MediaLibrary.removeAssetsFromAlbumAsync(moved.videoId, moved.toAlbumId);
  if (!restored) throw new Error("لم تؤكد مكتبة الوسائط استعادة الفيديو.");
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

async function getVideoFileSize(uri: string): Promise<number> {
  try {
    const file = await FileSystem.getInfoAsync(uri);
    return file.exists && "size" in file ? file.size ?? 0 : 0;
  } catch {
    return 0;
  }
}
