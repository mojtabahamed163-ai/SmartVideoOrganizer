import { VIDEO_CATEGORIES } from "./types";

export interface MediaStoreSnapshot {
  id: string;
  filename: string;
  relativePath: string;
  fileSizeBytes: number;
  mediaType: "video";
}

export interface ExpectedMediaState {
  id: string;
  fileSizeBytes: number;
  relativePath: string;
}

export function assertExactVideoSnapshot(snapshot: MediaStoreSnapshot, expected: ExpectedMediaState): void {
  if (
    snapshot.mediaType !== "video" ||
    snapshot.id !== expected.id ||
    !Number.isSafeInteger(snapshot.fileSizeBytes) ||
    snapshot.fileSizeBytes <= 0 ||
    snapshot.fileSizeBytes !== expected.fileSizeBytes ||
    snapshot.relativePath !== expected.relativePath
  ) {
    throw new Error("تعذر التحقق من هوية الفيديو ومساره وحجمه؛ أُوقفت العملية دون حذف.");
  }
}

export type VideoMoveDestinationKind = "category" | "restore";

export class UnsafeRestoreDestinationError extends Error {
  constructor() {
    super("لا يمكن نقل فيديو من جذر التخزين؛ يتعذر ضمان استعادته إلى الجذر لاحقاً، فبقي في مكانه.");
    this.name = "UnsafeRestoreDestinationError";
  }
}

export function assertSafeDestinationPath(path: string, kind: VideoMoveDestinationKind): void {
  if (kind === "restore" && path.length === 0) throw new UnsafeRestoreDestinationError();

  const safeRelativePath =
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !path.includes(":") &&
    !path.includes("//") &&
    !/[\u0000-\u001f\u007f]/.test(path) &&
    !path.split("/").some((segment) => segment === "." || segment === "..");
  const validCategoryPath =
    kind !== "category" ||
    VIDEO_CATEGORIES.some((category) => path === `Movies/فيديوهات_مرتبة - ${category}/`);

  if (!safeRelativePath || !validCategoryPath) {
    throw new Error("مسار الوجهة ليس مساراً نسبياً آمناً؛ تبقى وجهة التصنيف ضمن Movies/.");
  }
}
