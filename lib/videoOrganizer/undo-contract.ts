import { assertExactVideoSnapshot, type MediaStoreSnapshot } from "./move-contract";
import type { MovedVideo } from "./types";

export type UndoAction = "already-restored" | "move-back";

export function chooseUndoAction(snapshot: MediaStoreSnapshot, moved: MovedVideo): UndoAction {
  assertExactVideoSnapshot(snapshot, {
    id: moved.videoId,
    fileSizeBytes: moved.fileSizeBytes,
    relativePath: snapshot.relativePath,
  });
  if (snapshot.relativePath === moved.fromRelativePath) return "already-restored";
  if (snapshot.relativePath === moved.toRelativePath) return "move-back";
  throw new Error("الفيديو ليس في المسار الأصلي أو المصنف المتوقع؛ لم يُنقل ولم يُحذف.");
}
