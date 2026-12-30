import { describe, expect, it } from "vitest";

import { getSortedVideoFolderPath, isSafeSortedVideoFolderPath, normalizeVideoFolderName } from "./folder-names";
import {
  applyLearnedDecision,
  applyReviewDecision,
  extractLearningKeywords,
  hasMeaningfulVideoText,
  matchLearnedDecision,
  shouldRequestHumanReview,
  type LearnedDecision,
} from "./learning";
import type { ClassificationResult, VideoAsset } from "./types";

const video: VideoAsset = {
  id: "123",
  filename: "clip.mp4",
  uri: "content://media/123",
  mediaType: "video",
  durationSeconds: 20,
  fileSizeBytes: 1024,
  modifiedTimeMs: 1,
  albumId: "album-1",
  albumName: "Camera",
};

function result(overrides: Partial<ClassificationResult> = {}): ClassificationResult {
  return {
    category: null,
    confidence: 0,
    reason: "غير واضح",
    frameSimilarity: 10,
    extractedText: "مراجعة هاتف ذكي جديد",
    speechText: "camera quality and battery life",
    ...overrides,
  };
}

function rule(overrides: Partial<LearnedDecision> = {}): LearnedDecision {
  return {
    ruleId: "rule-1",
    keywords: ["مراجعة", "هاتف", "camera", "quality"],
    targetType: "folder",
    targetName: "أجهزة شخصية",
    createdAtMs: 10,
    ...overrides,
  };
}

describe("human review and local learning", () => {
  it("requests review below 60% only when at least two meaningful keywords exist", () => {
    expect(shouldRequestHumanReview(result({ confidence: 0.59 }))).toBe(true);
    expect(shouldRequestHumanReview(result({ confidence: 0.6 }))).toBe(false);
    expect(shouldRequestHumanReview(result({ confidence: 0.9 }))).toBe(false);
    expect(shouldRequestHumanReview(result({ confidence: 0.2, extractedText: "", speechText: "" }))).toBe(false);
    expect(shouldRequestHumanReview(result({ confidence: 0.2, extractedText: "في هذا الفيديو", speechText: "the and for" }))).toBe(false);
  });

  it("extracts normalized distinct Arabic and English keywords without common filler", () => {
    expect(extractLearningKeywords("إِلى مراجعة هاتف الهاتف، CAMERA quality and the"))
      .toEqual(["مراجعة", "هاتف", "الهاتف", "camera", "quality"]);
  });

  it("matches a learned rule only after a strong multi-keyword overlap", () => {
    const learned = rule();
    expect(matchLearnedDecision("مراجعة هاتف جديد مع camera quality", [learned])).toEqual(learned);
    expect(matchLearnedDecision("مراجعة هاتف فقط", [learned])).toBeNull();
  });

  it("prefers the strongest matching rule, then the newest rule on a tie", () => {
    const older = rule({ ruleId: "older", targetName: "أجهزة شخصية", createdAtMs: 1 });
    const newer = rule({ ruleId: "newer", targetName: "مراجعات تقنية", createdAtMs: 2 });
    expect(matchLearnedDecision("مراجعة هاتف camera quality", [older, newer])?.ruleId).toBe("newer");
  });

  it("learns ignore decisions as well as selected existing or custom folders", () => {
    const original = result();
    const ignored = applyReviewDecision(original, { kind: "ignore" });
    expect(ignored.category).toBeNull();
    expect(applyLearnedDecision(original, rule({ targetType: "ignore", targetName: "" })).category).toBeNull();
    expect(applyReviewDecision(original, { kind: "folder", folderName: "تكنولوجيا وأجهزة ذكية" }).category)
      .toBe("تكنولوجيا وأجهزة ذكية");
    expect(applyReviewDecision(original, { kind: "folder", folderName: "أجهزة شخصية" }).category)
      .toBe("أجهزة شخصية");
  });

  it("normalizes safe folder names and rejects traversal or path separators", () => {
    expect(normalizeVideoFolderName("  أجهزة   شخصية  ")).toBe("أجهزة شخصية");
    expect(normalizeVideoFolderName("../صور")).toBeNull();
    expect(normalizeVideoFolderName("مجلد/فرعي")).toBeNull();
    expect(normalizeVideoFolderName("أ\u0000جهزة")).toBeNull();
    expect(normalizeVideoFolderName("x".repeat(49))).toBeNull();
    expect(getSortedVideoFolderPath("أجهزة شخصية")).toBe("Movies/فيديوهات_مرتبة - أجهزة شخصية/");
    expect(isSafeSortedVideoFolderPath("Movies/فيديوهات_مرتبة - ألعاب/" )).toBe(true);
    expect(isSafeSortedVideoFolderPath("Movies/فيديوهات_مرتبة - ../صور/" )).toBe(false);
    expect(isSafeSortedVideoFolderPath("Pictures/ألعاب/" )).toBe(false);
  });

  it("does not create a review for high confidence or meaningless frame noise", () => {
    expect(hasMeaningfulVideoText(result())).toBe(true);
    expect(shouldRequestHumanReview(result({ confidence: 0.59, extractedText: "!!! ???", speechText: "" }))).toBe(false);
    expect(video.mediaType).toBe("video");
  });
});
