import { beforeEach, describe, expect, it, vi } from "vitest";

import { markHistoryMoveConfirmed, markHistoryUndone, readSortHistory, removeSortHistoryEntry, saveSortHistoryEntry } from "./history";
import type { MovedVideo, SortHistoryEntry } from "./types";

const storage = vi.hoisted(() => ({ raw: null as string | null, readError: false, writes: 0 }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => {
      if (storage.readError) throw new Error("storage unavailable");
      return storage.raw;
    }),
    setItem: vi.fn(async (_key: string, value: string) => { storage.writes += 1; storage.raw = value; }),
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
  categories: { ألعاب: 1 },
  cancelled: false,
};

beforeEach(() => {
  storage.raw = null;
  storage.readError = false;
  storage.writes = 0;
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

    expect(await readSortHistory()).toEqual([{ ...entry, moved: [failedMove] }]);
  });

  it("confirms a pending move and increments its category exactly once", async () => {
    await saveSortHistoryEntry(entry);

    await markHistoryMoveConfirmed(entry.id, failedMove.videoId);
    await markHistoryMoveConfirmed(entry.id, failedMove.videoId);

    const [saved] = await readSortHistory();
    expect(saved.moved.find((move) => move.videoId === failedMove.videoId)?.state).toBe("moved");
    expect(saved.categories).toEqual({ ألعاب: 2 });
  });

  it("does not confirm a move if the record cannot be read", async () => {
    storage.raw = JSON.stringify([entry]);
    storage.readError = true;

    await expect(markHistoryMoveConfirmed(entry.id, failedMove.videoId)).rejects.toThrow("حماية بياناته");
    expect(storage.writes).toBe(0);
  });

  it("does not allow deleting an entry with an unresolved pending intent", async () => {
    await saveSortHistoryEntry(entry);

    await expect(removeSortHistoryEntry(entry.id)).rejects.toThrow("نية نقل غير محسومة");
    expect(await readSortHistory()).toEqual([entry]);
  });

  it("serializes concurrent read-modify-write saves without losing either entry", async () => {
    const secondEntry: SortHistoryEntry = {
      ...entry,
      id: "run-2",
      processed: 0,
      moved: [],
      categories: {},
    };

    await Promise.all([saveSortHistoryEntry(entry), saveSortHistoryEntry(secondEntry)]);

    expect((await readSortHistory()).map((item) => item.id)).toEqual(["run-2", "run-1"]);
  });

  it("does not overwrite existing history when storage cannot be read", async () => {
    storage.raw = JSON.stringify([entry]);
    storage.readError = true;

    await expect(saveSortHistoryEntry({ ...entry, id: "run-2" })).rejects.toThrow("حماية بياناته");

    expect(storage.raw).toBe(JSON.stringify([entry]));
    expect(storage.writes).toBe(0);
  });
});
