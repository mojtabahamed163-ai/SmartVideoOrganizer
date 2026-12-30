import { describe, expect, it } from "vitest";

import { classifyVideoContent, isVideoMediaType } from "./classification";

describe("local video-only organizer rules", () => {
  it("accepts only assets whose media type is video", () => {
    expect(isVideoMediaType("video")).toBe(true);
    expect(isVideoMediaType("photo")).toBe(false);
    expect(isVideoMediaType("audio")).toBe(false);
    expect(isVideoMediaType("unknown")).toBe(false);
  });

  it("gives advice priority when advice and movie terms coexist", () => {
    const result = classifyVideoContent("movie scene: نصيحة لا تستسلم في حياتك", 32);
    expect(result.category).toBe("تطوير الذات ونصائح");
  });

  it("uses spoken words alongside visible OCR text", () => {
    const result = classifyVideoContent("", 32, "this smartphone review explains the camera");
    expect(result.category).toBe("تكنولوجيا وأجهزة ذكية");
    expect(result.speechText).toContain("smartphone");
  });

  it("keeps advice priority when it appears in the transcript", () => {
    const result = classifyVideoContent("movie episode", 32, "advice: learn from life and keep your goal");
    expect(result.category).toBe("تطوير الذات ونصائح");
  });

  it("classifies only above the strict 95 percent static-frame threshold", () => {
    expect(classifyVideoContent("", 96).category).toBe("خلفيات وموسيقى");
    expect(classifyVideoContent("", 95).category).toBe(null);
    expect(classifyVideoContent("smartphone review", 96).category).toBe("تكنولوجيا وأجهزة ذكية");
    expect(classifyVideoContent("نصيحة عن الهاتف", 96).category).toBe("تطوير الذات ونصائح");
  });

  it("leaves unrecognized content in place", () => {
    expect(classifyVideoContent("", 70).category).toBe(null);
  });
});
