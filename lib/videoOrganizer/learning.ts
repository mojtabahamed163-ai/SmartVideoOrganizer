import { isSafeVideoFolderName } from "./folder-names";
import type { ClassificationResult, VideoAsset } from "./types";

export type ReviewDecision =
  | { kind: "folder"; folderName: string }
  | { kind: "ignore" }
  | { kind: "cancel" };

export type LearnedTarget =
  | { type: "folder"; name: string }
  | { type: "ignore"; name: "" };

export interface LearnedDecision {
  ruleId: string;
  keywords: string[];
  targetType: "folder" | "ignore";
  targetName: string;
  createdAtMs: number;
}

export interface HumanReviewRequest {
  video: VideoAsset;
  result: ClassificationResult;
}

export type HumanReviewHandler = (request: HumanReviewRequest) => Promise<ReviewDecision>;

const STOP_WORDS = new Set([
  "على", "الى", "الي", "إلى", "في", "من", "عن", "هذا", "هذه", "ذلك", "التي", "الذي", "كان", "كانت", "مع", "هو", "هي", "ثم", "او", "أو", "ما", "لا", "لم", "لن", "كل", "بعد", "قبل", "بين", "عند", "حتى", "the", "and", "for", "with", "from", "that", "this", "are", "was", "were", "you", "your", "have", "has", "but", "not", "into", "about", "when", "what", "how", "then", "than",
]);

export function extractLearningKeywords(text: string): string[] {
  const normalized = text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[إأآ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/[\u064B-\u065F\u0670]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const words = normalized.split(/\s+/u).filter((word) => {
    const length = Array.from(word).length;
    return length >= 3 && !STOP_WORDS.has(word);
  });
  return [...new Set(words)].slice(0, 8);
}

export function hasMeaningfulVideoText(result: Pick<ClassificationResult, "extractedText" | "speechText">): boolean {
  const text = `${result.extractedText}\n${result.speechText}`;
  return extractLearningKeywords(text).length >= 2;
}

export function shouldRequestHumanReview(result: ClassificationResult): boolean {
  return Number.isFinite(result.confidence) && result.confidence < 0.6 && hasMeaningfulVideoText(result);
}

export function isValidLearnedDecision(decision: LearnedDecision): boolean {
  if (!Number.isFinite(decision.createdAtMs) || decision.createdAtMs < 0) return false;
  if (decision.targetType === "folder") {
    if (!isSafeVideoFolderName(decision.targetName)) return false;
  } else if (decision.targetType === "ignore") {
    if (decision.targetName !== "") return false;
  } else {
    return false;
  }
  const keywords = [...new Set(decision.keywords.filter((keyword) => typeof keyword === "string"))];
  return keywords.length >= 2 && keywords.length <= 8 && keywords.every((keyword) => extractLearningKeywords(keyword).includes(keyword));
}

export function matchLearnedDecision(text: string, decisions: readonly LearnedDecision[]): LearnedDecision | null {
  const input = new Set(extractLearningKeywords(text));
  if (input.size < 2) return null;

  const matches = decisions
    .filter(isValidLearnedDecision)
    .map((decision) => {
      const keywords = [...new Set(decision.keywords)];
      const overlap = keywords.filter((keyword) => input.has(keyword)).length;
      const minimumOverlap = Math.max(2, Math.ceil(keywords.length * 0.6));
      return { decision, overlap, minimumOverlap, ratio: overlap / keywords.length };
    })
    .filter((candidate) => candidate.overlap >= candidate.minimumOverlap)
    .sort((first, second) =>
      second.overlap - first.overlap ||
      second.ratio - first.ratio ||
      second.decision.createdAtMs - first.decision.createdAtMs,
    );

  return matches[0]?.decision ?? null;
}

export function applyLearnedDecision(
  result: ClassificationResult,
  decision: LearnedDecision,
): ClassificationResult {
  if (!isValidLearnedDecision(decision)) return result;
  if (decision.targetType === "ignore") {
    return {
      ...result,
      category: null,
      confidence: 1,
      reason: "طُبّق قرارك السابق محلياً: اترك الفيديو المشابه في مكانه.",
    };
  }
  return {
    ...result,
    category: decision.targetName,
    confidence: 1,
    reason: `طُبّق قرارك السابق محلياً للفيديوهات المشابهة: ${decision.targetName}.`,
  };
}

export function applyReviewDecision(result: ClassificationResult, decision: Exclude<ReviewDecision, { kind: "cancel" }>): ClassificationResult {
  if (decision.kind === "ignore") {
    return {
      ...result,
      category: null,
      confidence: 1,
      reason: "اختار المستخدم ترك الفيديو في مكانه؛ حُفظ القرار محلياً للتعلّم.",
    };
  }
  if (!isSafeVideoFolderName(decision.folderName)) throw new Error("اسم المجلد المخصص غير صالح.");
  return {
    ...result,
    category: decision.folderName,
    confidence: 1,
    reason: `اختار المستخدم مجلد «${decision.folderName}»؛ حُفظ الاختيار محلياً للتعلّم.`,
  };
}
