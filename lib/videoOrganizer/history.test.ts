import { beforeEach, describe, expect, it, vi } from "vitest";

import { markHistoryUndone, readSortHistory, saveSortHistoryEntry } from "./history";
import type { MovedVideo, SortHistoryEntry } from "./types";

const storage = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => storage.raw),
    setItem: vi.fn(async (_key: string, value: string) => { storage.raw = value; }),
  },
}));

const firstMove: MovedVideo = {
  videoId: "video-1",
  filename: "one.mp4",
  fromAlbumId: null,
  category: "ألعاب",
  fromRelativePath: "DCIM/Camera/",
  toRelativePath: "Movies/فيديوهات_مرتبة - ألعاب/",
  fileSizeBytes: 3_000_000_001,
  state: "moved",
};
const failedMove: MovedVideo = { ...firstMove, videoId: "video-2", filename: "two.mp4", state: "pending" };
const entry: SortHistoryEntry = {
  id: "run-1",
  folderName: "فيديوهات أخرى",
  startedAt: new Date(0).toISOString(),
  processed: 2,
  moved: [firstMove, failedMove],
  categories: { ألعاب: 2 },
  cancelled: false,
};

beforeEach(() => {
  storage.raw = null;
});

describe("local sort history undo state", () => {
  it("retains only failed or pending moves for a retry after partial undo", async () => {
    await saveSortHistoryEntry(entry);
    await markHistoryUndone(entry.id, [failedMove]);

    expect(await readSortHistory()).toEqual([{ ...entry, moved: [failedMove] }]);
  });

  it("clears all moves after a complete undo", async () => {
    await saveSortHistoryEntry(entry);
    await markHistoryUndone(entry.id);

    expect(await readSortHistory()).toEqual([{ ...entry, moved: [] }]);
  });
});
