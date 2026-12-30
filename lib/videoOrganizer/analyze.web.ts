import type { ClassificationResult, VideoAsset } from "./types";
import type { ProcessingMode } from "./analyze.native";
import type { HumanReviewHandler } from "./learning";

export async function analyzeVideoLocally(
  _video: VideoAsset,
  _mode: ProcessingMode = "fast",
  _requestReview?: HumanReviewHandler,
): Promise<ClassificationResult | null> {
  throw new Error("تحليل الفيديو المحلي يتطلب تطبيق Android الأصلي، وليس معاينة الويب.");
}
