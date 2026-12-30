import { describe, expect, it } from "vitest";

import { addVideoFileSize } from "./video-folder-size";

describe("video-folder size summaries", () => {
  it("sums only known video sizes and marks a missing size as incomplete", () => {
    const summary = [1_024, null, 2_048].reduce(
      addVideoFileSize,
      { totalSizeBytes: 0, sizeComplete: true },
    );

    expect(summary).toEqual({ totalSizeBytes: 3_072, sizeComplete: false });
  });

  it("keeps a complete summary when every video size is known", () => {
    const summary = [0, 1_024, 2_048].reduce(
      addVideoFileSize,
      { totalSizeBytes: 0, sizeComplete: true },
    );

    expect(summary).toEqual({ totalSizeBytes: 3_072, sizeComplete: true });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    "marks invalid file size %s as incomplete",
    (fileSizeBytes) => {
      expect(addVideoFileSize({ totalSizeBytes: 5, sizeComplete: true }, fileSizeBytes)).toEqual({
        totalSizeBytes: 5,
        sizeComplete: false,
      });
    },
  );
});
