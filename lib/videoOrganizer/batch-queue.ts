import { isValidVideoCategory } from "./classification";
import type { VideoCategory } from "./types";

/** A classification candidate considered for a category batch. */
export interface VideoCandidate {
  videoId: string;
  category: VideoCategory | null;
  confidence: number;
}

/** Ready groups contain only categories that reached the minimum batch size. */
export type ReadyBatches = Partial<Record<VideoCategory, VideoCandidate[]>>;

/** Candidates waiting for their category to reach the minimum batch size. */
export type WaitingCandidates = Map<string, VideoCandidate>;

export interface BatchQueueResult {
  readyBatches: ReadyBatches;
  waiting: WaitingCandidates;
}

export const MINIMUM_BATCH_SIZE = 5;
export const MINIMUM_CONFIDENCE = 0.6;

/**
 * Merge the existing waiting list with newly classified candidates and emit
 * every category group that has at least five eligible, unique videos.
 * New candidates replace earlier candidates with the same videoId, even when
 * the new value is ineligible; this prevents stale classifications from moving.
 */
export function buildCategoryBatches(
  currentWaiting: readonly VideoCandidate[],
  newCandidates: readonly VideoCandidate[],
): BatchQueueResult {
  const latestByVideoId = new Map<string, unknown>();

  for (const candidate of currentWaiting) {
    const videoId = getVideoId(candidate);
    if (videoId !== null) latestByVideoId.set(videoId, candidate);
  }

  for (const candidate of newCandidates) {
    const videoId = getVideoId(candidate);
    if (videoId !== null) latestByVideoId.set(videoId, candidate);
  }

  const groups = new Map<VideoCategory, VideoCandidate[]>();
  const eligibleByVideoId = new Map<string, VideoCandidate>();

  for (const [videoId, candidate] of latestByVideoId) {
    if (!isEligibleCandidate(candidate)) continue;

    eligibleByVideoId.set(videoId, candidate);
    const group = groups.get(candidate.category) ?? [];
    group.push(candidate);
    groups.set(candidate.category, group);
  }

  const readyBatches: ReadyBatches = {};
  const readyVideoIds = new Set<string>();

  for (const [category, candidates] of groups) {
    if (candidates.length < MINIMUM_BATCH_SIZE) continue;
    readyBatches[category] = candidates;
    for (const candidate of candidates) readyVideoIds.add(candidate.videoId);
  }

  const waiting: WaitingCandidates = new Map();
  for (const [videoId, candidate] of eligibleByVideoId) {
    if (!readyVideoIds.has(videoId)) waiting.set(videoId, candidate);
  }

  return { readyBatches, waiting };
}

function getVideoId(candidate: unknown): string | null {
  if (typeof candidate !== "object" || candidate === null || !("videoId" in candidate)) {
    return null;
  }

  const videoId = candidate.videoId;
  return typeof videoId === "string" && videoId.trim().length > 0 ? videoId : null;
}

function isEligibleCandidate(candidate: unknown): candidate is VideoCandidate & { category: VideoCategory } {
  if (typeof candidate !== "object" || candidate === null) return false;
  if (!("videoId" in candidate) || !("category" in candidate) || !("confidence" in candidate)) {
    return false;
  }

  const { videoId, category, confidence } = candidate;
  return (
    typeof videoId === "string" &&
    videoId.trim().length > 0 &&
    typeof category === "string" &&
    isValidVideoCategory(category) &&
    typeof confidence === "number" &&
    Number.isFinite(confidence) &&
    confidence >= MINIMUM_CONFIDENCE &&
    confidence <= 1
  );
}
