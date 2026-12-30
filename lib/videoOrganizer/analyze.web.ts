import type { ClassificationResult, VideoAsset } from "./types";
import type { ProcessingMode } from "./analyze.native";

export async function analyzeVideoLocally(
  _video: VideoAsset,
  _mode: ProcessingMode = "fast",
): Promise<ClassificationResult> {
  throw new Error("تحليل الفيديو المحلي يتطلب تطبيق Android الأصلي، وليس معاينة الويب.");
}
