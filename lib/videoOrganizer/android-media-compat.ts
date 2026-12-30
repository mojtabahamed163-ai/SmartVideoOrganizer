export const MIN_SAFE_MEDIASTORE_API = 30;
export const VIDEO_ONLY_PERMISSION_API = 33;

export type AndroidMediaPermissionMode = "video-only" | "legacy-shared-media";

export function isAndroidMediaLibrarySupported(platform: string, version: number | string): boolean {
  const apiLevel = Number(version);
  return platform === "android" && Number.isInteger(apiLevel) && apiLevel >= MIN_SAFE_MEDIASTORE_API;
}

export function getAndroidMediaPermissionMode(version: number | string): AndroidMediaPermissionMode {
  return Number(version) >= VIDEO_ONLY_PERMISSION_API ? "video-only" : "legacy-shared-media";
}
