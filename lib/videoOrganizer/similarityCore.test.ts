import { describe, expect, it } from "vitest";

import { similarityPercent } from "./similarityCore";

describe("frame luminance similarity", () => {
  it("reports identical frame samples as 100 percent", () => {
    expect(similarityPercent([0, 50, 125, 255], [0, 50, 125, 255])).toBe(100);
  });

  it("reports opposite luminance samples as zero percent", () => {
    expect(similarityPercent([0, 0, 0, 0], [255, 255, 255, 255])).toBe(0);
  });

  it("rejects mismatched sample dimensions", () => {
    expect(similarityPercent([1, 2], [1])).toBe(0);
  });
});
