import * as FileSystem from "expo-file-system/legacy";
import * as VideoThumbnails from "expo-video-thumbnails";

import { classifyVideoContent } from "./classification";
import { compareVideoFrames } from "./similarity.native";
import { recognizeVideoFrameText } from "./ocr.native";
import type { ClassificationResult, VideoAsset } from "./types";

export type ProcessingMode = "fast" | "battery";

export async function analyzeVideoLocally(
  video: VideoAsset,
  mode: ProcessingMode = "fast",
): Promise<ClassificationResult> {
  if (video.mediaType !== "video") throw new Error("تم رفض أصل غير فيديو.");
  const quality = mode === "battery" ? 0.28 : 0.55;
  const first = await VideoThumbnails.getThumbnailAsync(video.uri, { time: 0, quality });
  const midpointMs = Math.max(0, Math.floor((video.durationSeconds * 1000) / 2));
  let midpoint = first;
  try {
    midpoint = await VideoThumbnails.getThumbnailAsync(video.uri, { time: midpointMs, quality });
    const similarity = await compareVideoFrames(first.uri, midpoint.uri);
    const [firstText, midpointText] = await Promise.all([
      recognizeVideoFrameText(first.uri),
      recognizeVideoFrameText(midpoint.uri),
    ]);
    return classifyVideoContent(`${firstText}\n${midpointText}`, similarity);
  } finally {
    await Promise.all(
      [...new Set([first.uri, midpoint.uri])].map((uri) =>
        FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined),
      ),
    );
  }
}
