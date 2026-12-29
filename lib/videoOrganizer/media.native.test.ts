import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as MediaLibrary from "expo-media-library/legacy";

import { undoMovedVideo } from "./media.native";
import type { MovedVideo } from "./types";

const platform = vi.hoisted(() => ({ OS: "android", Version: 34 }));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-file-system/legacy", () => ({ getInfoAsync: vi.fn() }));
vi.mock("expo-media-library/legacy", () => ({
  addAssetsToAlbumAsync: vi.fn(),
  removeAssetsFromAlbumAsync: vi.fn(),
}));

const rootMove: MovedVideo = {
  videoId: "video-root-1",
  filename: "root-video.mp4",
  fromAlbumId: null,
  toAlbumId: "sorted-album",
  category: "تكنولوجيا وأجهزة ذكية",
};

beforeEach(() => {
  vi.mocked(MediaLibrary.addAssetsToAlbumAsync).mockResolvedValue(true);
  vi.mocked(MediaLibrary.removeAssetsFromAlbumAsync).mockResolvedValue(true);
});

afterEach(() => {
  platform.OS = "android";
  platform.Version = 34;
  vi.clearAllMocks();
});

describe("undoMovedVideo", () => {
  it("restores a root-library video by removing its membership in the sorted album", async () => {
    await expect(undoMovedVideo(rootMove)).resolves.toBeUndefined();

    expect(MediaLibrary.removeAssetsFromAlbumAsync).toHaveBeenCalledWith(rootMove.videoId, rootMove.toAlbumId);
    expect(MediaLibrary.addAssetsToAlbumAsync).not.toHaveBeenCalled();
  });

  it("returns an album-origin video to its original album", async () => {
    const moved: MovedVideo = { ...rootMove, fromAlbumId: "camera-roll" };

    await expect(undoMovedVideo(moved)).resolves.toBeUndefined();

    expect(MediaLibrary.addAssetsToAlbumAsync).toHaveBeenCalledWith(moved.videoId, "camera-roll", false);
    expect(MediaLibrary.removeAssetsFromAlbumAsync).not.toHaveBeenCalled();
  });

  it("keeps a failed restoration visible as a failed operation", async () => {
    vi.mocked(MediaLibrary.removeAssetsFromAlbumAsync).mockResolvedValueOnce(false);

    await expect(undoMovedVideo(rootMove)).rejects.toThrow("لم تؤكد مكتبة الوسائط استعادة الفيديو.");
  });
});
