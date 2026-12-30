import { describe, expect, it } from "vitest";

import { buildCategoryBatches, type VideoCandidate } from "./batch-queue";
import type { VideoCategory } from "./types";

const category: VideoCategory = "ألعاب";

function candidate(videoId: string, overrides: Partial<VideoCandidate> = {}): VideoCandidate {
  return { videoId, category, confidence: 0.8, ...overrides };
}

describe("buildCategoryBatches", () => {
  it.each([1, 2, 3, 4])("keeps %i candidates waiting without emitting a batch", (count) => {
    const result = buildCategoryBatches(
      Array.from({ length: count }, (_, index) => candidate(`video-${index}`)),
      [],
    );

    expect(result.readyBatches[category]).toBeUndefined();
    expect(result.waiting.size).toBe(count);
  });

  it("emits a batch at the five-video threshold and removes it from waiting", () => {
    const result = buildCategoryBatches(
      [],
      Array.from({ length: 5 }, (_, index) => candidate(`video-${index}`)),
    );

    expect(result.readyBatches[category]).toHaveLength(5);
    expect(result.waiting.size).toBe(0);
  });

  it("combines candidates across calls and across the waiting and new lists", () => {
    const first = buildCategoryBatches([], [candidate("video-1"), candidate("video-2")]);
    const second = buildCategoryBatches([...first.waiting.values()], [
      candidate("video-3"),
      candidate("video-4"),
      candidate("video-5"),
    ]);

    expect(second.readyBatches[category]?.map(({ videoId }) => videoId)).toEqual([
      "video-1",
      "video-2",
      "video-3",
      "video-4",
      "video-5",
    ]);
    expect(second.waiting.size).toBe(0);
  });

  it("lets a new candidate replace the previous candidate with the same videoId", () => {
    const result = buildCategoryBatches(
      [candidate("same-video", { category: "ألعاب" })],
      [candidate("same-video", { category: "تصوير ومونتاج", confidence: 0.95 })],
    );

    expect(result.waiting.size).toBe(1);
    expect(result.waiting.get("same-video")).toEqual(
      candidate("same-video", { category: "تصوير ومونتاج", confidence: 0.95 }),
    );
    expect(result.readyBatches[category]).toBeUndefined();
  });

  it("does not duplicate videoIds and keeps the latest candidate when merging", () => {
    const result = buildCategoryBatches(
      [candidate("repeat"), candidate("other-1"), candidate("other-2")],
      [candidate("repeat", { confidence: 0.99 }), candidate("other-3"), candidate("other-4")],
    );

    const batch = result.readyBatches[category];
    expect(batch).toHaveLength(5);
    expect(batch?.filter(({ videoId }) => videoId === "repeat")).toHaveLength(1);
    expect(batch?.find(({ videoId }) => videoId === "repeat")?.confidence).toBe(0.99);
  });

  it("excludes null, invalid, and low-confidence candidates from both batches and waiting", () => {
    const invalidCandidates = [
      candidate("uncategorized", { category: null }),
      candidate("low-confidence", { confidence: 0.59 }),
      candidate("unknown-category", { category: "not-a-category" as VideoCategory }),
      candidate("invalid-confidence", { confidence: Number.NaN }),
    ];

    const result = buildCategoryBatches([], [
      ...invalidCandidates,
      candidate("eligible-1"),
      candidate("eligible-2"),
      candidate("eligible-3"),
      candidate("eligible-4"),
    ]);

    expect(result.readyBatches[category]).toBeUndefined();
    expect([...result.waiting.keys()]).toEqual([
      "eligible-1",
      "eligible-2",
      "eligible-3",
      "eligible-4",
    ]);
  });

  it("drops a stale waiting candidate when a newer value for its id is ineligible", () => {
    const result = buildCategoryBatches(
      [candidate("video-1"), candidate("video-2"), candidate("video-3"), candidate("video-4")],
      [candidate("video-1", { category: null })],
    );

    expect(result.readyBatches[category]).toBeUndefined();
    expect([...result.waiting.keys()]).toEqual(["video-2", "video-3", "video-4"]);
  });
});
