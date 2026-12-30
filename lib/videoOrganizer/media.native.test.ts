import { describe, expect, it } from "vitest";

import { moveAfterPersistingIntent } from "./move-intent";
import { chooseUndoAction } from "./undo-contract";
import { getAndroidMediaPermissionMode, isAndroidMediaLibrarySupported } from "./android-media-compat";
import type { MovedVideo } from "./types";

const moved: MovedVideo = {
  videoId: "video-1",
  filename: "clip.mp4",
  fromAlbumId: null,
  category: "ألعاب",
  fromRelativePath: "DCIM/Camera/",
  toRelativePath: "Movies/فيديوهات_مرتبة - ألعاب/",
  fileSizeBytes: 3_000_000_001,
  state: "pending",
};

describe("Android media library compatibility", () => {
  it.each([30, 31, 32, 33, 35])("supports safe video library operations at Android API %i", (apiLevel) => {
    expect(isAndroidMediaLibrarySupported("android", apiLevel)).toBe(true);
  });

  it("supports Android 12 (API 31) with the legacy media permission scope", () => {
    expect(getAndroidMediaPermissionMode(31)).toBe("legacy-shared-media");
  });

  it("uses video-only permission from Android 13 (API 33)", () => {
    expect(getAndroidMediaPermissionMode(33)).toBe("video-only");
  });

  it("rejects platforms below the safe MediaStore move API", () => {
    expect(isAndroidMediaLibrarySupported("android", 29)).toBe(false);
    expect(isAndroidMediaLibrarySupported("ios", 35)).toBe(false);
    expect(isAndroidMediaLibrarySupported("web", 35)).toBe(false);
  });
});

describe("Undo move reconciliation", () => {
  it("treats a pending move still at its exact source path as already restored", () => {
    expect(chooseUndoAction({ id: "video-1", filename: "clip.mp4", relativePath: moved.fromRelativePath, fileSizeBytes: moved.fileSizeBytes, mediaType: "video" }, moved)).toBe("already-restored");
  });

  it("offers a direct move back only when the same ID and exact size are at the recorded destination", () => {
    expect(chooseUndoAction({ id: "video-1", filename: "clip.mp4", relativePath: moved.toRelativePath, fileSizeBytes: moved.fileSizeBytes, mediaType: "video" }, moved)).toBe("move-back");
  });

  it.each([
    { id: "video-2", relativePath: moved.toRelativePath, fileSizeBytes: moved.fileSizeBytes },
    { id: "video-1", relativePath: "Movies/Unexpected/", fileSizeBytes: moved.fileSizeBytes },
    { id: "video-1", relativePath: moved.toRelativePath, fileSizeBytes: moved.fileSizeBytes - 1 },
  ])("keeps an unprovable partial state for retry without deletion", (partial) => {
    expect(() => chooseUndoAction({ ...partial, filename: "clip.mp4", mediaType: "video" }, moved)).toThrow();
  });
});

describe("persisted move intent", () => {
  it("does not move the original when saving the pending intent fails", async () => {
    let moveCalled = false;
    await expect(
      moveAfterPersistingIntent(
        async () => { throw new Error("storage unavailable"); },
        async () => { moveCalled = true; },
      ),
    ).rejects.toThrow("storage unavailable");
    expect(moveCalled).toBe(false);
  });

  it("leaves the pending intent persisted when Android rejects the move", async () => {
    let pendingStored = false;
    await expect(
      moveAfterPersistingIntent(
        async () => { pendingStored = true; },
        async () => { throw new Error("Android permission denied"); },
      ),
    ).rejects.toThrow("Android permission denied");
    expect(pendingStored).toBe(true);
  });
});
