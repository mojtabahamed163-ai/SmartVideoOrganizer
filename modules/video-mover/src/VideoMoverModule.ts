import { requireNativeModule } from "expo";

export type MediaStoreSnapshot = {
  id: string;
  filename: string;
  relativePath: string;
  fileSizeBytes: number;
  mediaType: "video";
};

export type NativeVideoAsset = {
  id: string;
  filename: string;
  uri: string;
  mediaType: "video";
  durationSeconds: number;
  fileSizeBytes: number;
  modifiedTimeMs: number;
  relativePath: string;
  albumName: string;
};

export type VideoMoverNativeModule = {
  getVideoAssets(relativePath: string | null, videoIds: string[] | null): Promise<NativeVideoAsset[]>;
  getVideoSnapshot(id: string): Promise<MediaStoreSnapshot>;
  moveVideo(
    id: string,
    expectedSize: number,
    expectedPath: string,
    destinationPath: string,
    destinationKind: "category" | "restore",
  ): Promise<MediaStoreSnapshot>;
};

export function getVideoMoverModule(): VideoMoverNativeModule {
  return requireNativeModule<VideoMoverNativeModule>("VideoMover");
}
