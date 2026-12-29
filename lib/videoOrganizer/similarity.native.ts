import * as FileSystem from "expo-file-system/legacy";
import jpeg from "jpeg-js";
import { toByteArray } from "base64-js";

import { similarityPercent } from "./similarityCore";

const GRID = 32;

/** يقارن عينات إضاءة من إطارين مؤقتين مشتقين من الفيديو فقط. */
export async function compareVideoFrames(firstFrameUri: string, secondFrameUri: string): Promise<number> {
  const [firstBase64, secondBase64] = await Promise.all([
    FileSystem.readAsStringAsync(firstFrameUri, { encoding: FileSystem.EncodingType.Base64 }),
    FileSystem.readAsStringAsync(secondFrameUri, { encoding: FileSystem.EncodingType.Base64 }),
  ]);
  const first = jpeg.decode(toByteArray(firstBase64), { useTArray: true });
  const second = jpeg.decode(toByteArray(secondBase64), { useTArray: true });
  if (first.width < 1 || first.height < 1 || second.width < 1 || second.height < 1) return 0;

  const firstSamples: number[] = [];
  const secondSamples: number[] = [];
  for (let y = 0; y < GRID; y += 1) {
    for (let x = 0; x < GRID; x += 1) {
      firstSamples.push(luminance(first.data, sampleIndex(x, y, first.width, first.height)));
      secondSamples.push(luminance(second.data, sampleIndex(x, y, second.width, second.height)));
    }
  }
  return similarityPercent(firstSamples, secondSamples);
}

function sampleIndex(x: number, y: number, width: number, height: number): number {
  const px = Math.min(width - 1, Math.floor(((x + 0.5) / GRID) * width));
  const py = Math.min(height - 1, Math.floor(((y + 0.5) / GRID) * height));
  return (py * width + px) * 4;
}

function luminance(rgba: Uint8Array, index: number): number {
  return 0.299 * rgba[index] + 0.587 * rgba[index + 1] + 0.114 * rgba[index + 2];
}
