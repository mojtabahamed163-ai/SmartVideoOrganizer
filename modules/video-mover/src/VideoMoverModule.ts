import { requireNativeModule } from "expo";

export type MediaStoreSnapshot = {
  id: string;
  filename: string;
  relativePath: string;
  fileSizeBytes: number;
  mediaType: "video";
};

export type VideoMoverNativeModule = {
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
