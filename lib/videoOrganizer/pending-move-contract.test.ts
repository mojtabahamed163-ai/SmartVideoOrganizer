import { describe, expect, it } from "vitest";

import { choosePendingMoveRecovery } from "./pending-move-contract";
import type { MovedVideo } from "./types";

const pending: MovedVideo = {
  videoId: "video-17",
  filename: "clip.mp4",
  fromAlbumId: "album-1",
  category: "ألعاب",
  fromRelativePath: "DCIM/Camera/",
  toRelativePath: "Movies/فيديوهات_مرتبة - ألعاب/",
  fileSizeBytes: 3_000_000_001,
  state: "pending",
};

const snapshot = (relativePath: string) => ({
  id: pending.videoId,
  fileSizeBytes: pending.fileSizeBytes,
  relativePath,
  mediaType: "video" as const,
});

describe("pending move recovery", () => {
  it("retries only when the exact original remains at the recorded source", () => {
    expect(choosePendingMoveRecovery(snapshot(pending.fromRelativePath), pending)).toBe("retry");
  });

  it("confirms an interrupted save when the exact original is already at the destination", () => {
    expect(choosePendingMoveRecovery(snapshot(pending.toRelativePath), pending)).toBe("confirm-moved");
  });

  it.each([
    { ...snapshot(pending.fromRelativePath), id: "another-video" },
    { ...snapshot(pending.fromRelativePath), fileSizeBytes: pending.fileSizeBytes - 1 },
    { ...snapshot(pending.fromRelativePath), mediaType: "image" as unknown as "video" },
    snapshot("Movies/Unexpected/"),
  ])("refuses to move or confirm any unprovable state", (current) => {
    expect(() => choosePendingMoveRecovery(current, pending)).toThrow();
  });
});
