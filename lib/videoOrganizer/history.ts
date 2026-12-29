import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MovedVideo, SortHistoryEntry } from "./types";

const HISTORY_KEY = "smart-video-organizer:history:v1";

export async function readSortHistory(): Promise<SortHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SortHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export async function saveSortHistoryEntry(entry: SortHistoryEntry): Promise<void> {
  const current = await readSortHistory();
  const next = [entry, ...current.filter((item) => item.id !== entry.id)].slice(0, 50);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

export async function removeSortHistoryEntry(id: string): Promise<void> {
  const current = await readSortHistory();
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(current.filter((item) => item.id !== id)));
}

export async function markHistoryUndone(id: string, remainingMoved: MovedVideo[] = []): Promise<void> {
  const current = await readSortHistory();
  const updated = current.map((entry) => entry.id === id ? { ...entry, moved: remainingMoved } : entry);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
}
