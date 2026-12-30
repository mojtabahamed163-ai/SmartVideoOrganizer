import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MovedVideo, SortHistoryEntry } from "./types";

const HISTORY_KEY = "smart-video-organizer:history:v1";
let historyQueue: Promise<void> = Promise.resolve();

function withHistoryLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = historyQueue.then(operation, operation);
  historyQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function readSortHistoryUnlocked(): Promise<SortHistoryEntry[]> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(HISTORY_KEY);
  } catch {
    throw new Error("تعذر قراءة سجل النقل المحفوظ؛ أُوقفت العملية لحماية بياناته.");
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("تعذر قراءة سجل النقل المحفوظ؛ أُوقفت العملية لحماية بياناته.");
  }
  if (!Array.isArray(parsed)) throw new Error("صيغة سجل النقل غير صالحة؛ أُوقفت الكتابة لحماية بياناته.");
  return parsed as SortHistoryEntry[];
}

function copyEntry(entry: SortHistoryEntry): SortHistoryEntry {
  return {
    ...entry,
    moved: entry.moved.map((move) => ({ ...move })),
    categories: { ...entry.categories },
  };
}

export function readSortHistory(): Promise<SortHistoryEntry[]> {
  return withHistoryLock(readSortHistoryUnlocked);
}

export function saveSortHistoryEntry(entry: SortHistoryEntry): Promise<void> {
  const snapshot = copyEntry(entry);
  return withHistoryLock(async () => {
    const current = await readSortHistoryUnlocked();
    const next = [snapshot, ...current.filter((item) => item.id !== snapshot.id)].slice(0, 50);
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  });
}

export function removeSortHistoryEntry(id: string): Promise<void> {
  return withHistoryLock(async () => {
    const current = await readSortHistoryUnlocked();
    const target = current.find((item) => item.id === id);
    if (target?.moved.some((move) => move.state === "pending")) {
      throw new Error("لا يمكن حذف سجل يحتوي على نية نقل غير محسومة.");
    }
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(current.filter((item) => item.id !== id)));
  });
}

export function markHistoryUndone(id: string, remainingMoved: MovedVideo[] = []): Promise<void> {
  const remainingSnapshot = remainingMoved.map((move) => ({ ...move }));
  return withHistoryLock(async () => {
    const current = await readSortHistoryUnlocked();
    const updated = current.map((entry) => {
      if (entry.id !== id) return entry;
      const retained = new Map(remainingSnapshot.map((move) => [move.videoId, move]));
      for (const move of entry.moved) {
        if (move.state === "pending") retained.set(move.videoId, move);
      }
      return { ...entry, moved: [...retained.values()] };
    });
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  });
}

export function markHistoryMoveConfirmed(entryId: string, videoId: string): Promise<void> {
  return withHistoryLock(async () => {
    const current = await readSortHistoryUnlocked();
    const entryIndex = current.findIndex((entry) => entry.id === entryId);
    if (entryIndex < 0) throw new Error("لم يعد سجل عملية الفرز موجوداً.");

    const entry = current[entryIndex];
    const moveIndex = entry.moved.findIndex((move) => move.videoId === videoId);
    if (moveIndex < 0) throw new Error("لم تعد نية نقل الفيديو موجودة في السجل.");
    if (entry.moved[moveIndex].state !== "pending") return;

    const moved = [...entry.moved];
    moved[moveIndex] = { ...moved[moveIndex], state: "moved" };
    const categories = { ...entry.categories };
    categories[moved[moveIndex].category] = (categories[moved[moveIndex].category] ?? 0) + 1;
    const next = [...current];
    next[entryIndex] = { ...entry, moved, categories };
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  });
}
