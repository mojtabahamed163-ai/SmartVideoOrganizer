const SORTED_FOLDER_PREFIX = "Movies/فيديوهات_مرتبة - ";
const SAFE_FOLDER_LABEL = /^[\p{L}\p{N} _()\-]+$/u;

export function normalizeVideoFolderName(value: string): string | null {
  const normalized = value.normalize("NFC").replace(/\s+/gu, " ").trim();
  return isSafeVideoFolderName(normalized) ? normalized : null;
}

export function isSafeVideoFolderName(value: string): boolean {
  const length = Array.from(value).length;
  return (
    length > 0 &&
    length <= 48 &&
    value === value.normalize("NFC") &&
    value === value.trim() &&
    SAFE_FOLDER_LABEL.test(value) &&
    value !== "." &&
    value !== ".."
  );
}

export function getSortedVideoFolderPath(folderName: string): string {
  const normalized = normalizeVideoFolderName(folderName);
  if (!normalized) throw new Error("اسم المجلد غير آمن أو طويل أكثر من الحد المسموح.");
  return `${SORTED_FOLDER_PREFIX}${normalized}/`;
}

export function isSafeSortedVideoFolderPath(path: string): boolean {
  if (!path.startsWith(SORTED_FOLDER_PREFIX) || !path.endsWith("/")) return false;
  const folderName = path.slice(SORTED_FOLDER_PREFIX.length, -1);
  return isSafeVideoFolderName(folderName) && getSortedVideoFolderPath(folderName) === path;
}
