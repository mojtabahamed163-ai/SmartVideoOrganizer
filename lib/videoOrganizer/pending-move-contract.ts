import type { MovedVideo } from "./types";

export interface PendingMoveSnapshot {
  id: string;
  fileSizeBytes: number;
  relativePath: string;
  mediaType: "video";
}

export type PendingMoveRecoveryAction = "retry" | "confirm-moved";

export function choosePendingMoveRecovery(
  snapshot: PendingMoveSnapshot,
  pending: MovedVideo,
): PendingMoveRecoveryAction {
  if (
    snapshot.mediaType !== "video" ||
    snapshot.id !== pending.videoId ||
    !Number.isSafeInteger(snapshot.fileSizeBytes) ||
    snapshot.fileSizeBytes <= 0 ||
    snapshot.fileSizeBytes !== pending.fileSizeBytes
  ) {
    throw new Error("تعذر إثبات هوية الفيديو وحجمه؛ بقيت نية النقل دون تغيير.");
  }

  if (snapshot.relativePath === pending.fromRelativePath) return "retry";
  if (snapshot.relativePath === pending.toRelativePath) return "confirm-moved";
  throw new Error("مسار الفيديو لا يطابق المصدر ولا الوجهة المسجلين؛ بقيت النية دون نقل أو حذف.");
}
