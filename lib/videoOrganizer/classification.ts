import { VIDEO_CATEGORIES, type ClassificationResult, type VideoCategory } from "./types";

const RULES: Array<{ category: VideoCategory; terms: string[] }> = [
  {
    category: "تطوير الذات ونصائح",
    terms: ["نصيحة", "تذكر", "لا تستسلم", "تعلم", "حياتك", "هدف", "تحفيز", "motivation", "advice", "habit", "goal"],
  },
  {
    category: "تكنولوجيا وأجهزة ذكية",
    terms: ["هاتف", "آيفون", "سامسونج", "تقنية", "جهاز", "تطبيق", "android", "iphone", "phone", "technology", "smartphone"],
  },
  {
    category: "تصوير ومونتاج",
    terms: ["كاميرا", "تصوير", "مونتاج", "فيديو", "عدسة", "camera", "editing", "filming", "video editor"],
  },
  {
    category: "ألعاب",
    terms: ["لعبة", "ألعاب", "قيمر", "gameplay", "gaming", "playstation", "xbox"],
  },
  {
    category: "أفلام ومسلسلات",
    terms: ["فيلم", "مسلسل", "حلقة", "ممثل", "مشهد", "movie", "series", "episode", "cinema"],
  },
];

function normalize(text: string): string {
  return text
    .toLocaleLowerCase()
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyVideoContent(
  extractedText: string,
  frameSimilarity: number,
  speechText = "",
): ClassificationResult {
  const visualText = normalize(extractedText);
  const spokenText = normalize(speechText);
  const combinedText = `${visualText} ${spokenText}`.trim();
  const scores = new Map<VideoCategory, number>();
  for (const rule of RULES) {
    const visualScore = rule.terms.reduce((total, term) => total + (visualText.includes(normalize(term)) ? 1 : 0), 0);
    const speechScore = rule.terms.reduce((total, term) => total + (spokenText.includes(normalize(term)) ? 1 : 0), 0);
    const score = visualScore + speechScore * 1.25;
    if (score > 0) scores.set(rule.category, score);
  }

  // A meaningful spoken or visible self-development hint outranks entertainment vocabulary.
  const adviceScore = scores.get("تطوير الذات ونصائح") ?? 0;
  if (adviceScore > 0) {
    return {
      category: "تطوير الذات ونصائح",
      confidence: Math.min(0.94, 0.68 + adviceScore * 0.08),
      reason: "عُثر على كلمات مرتبطة بالنصيحة أو تطوير الذات في النص المرئي أو الكلام المحلي.",
      frameSimilarity,
      extractedText,
      speechText,
    };
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (ranked.length > 0) {
    const [category, score] = ranked[0];
    return {
      category,
      confidence: Math.min(0.9, 0.56 + score * 0.1),
      reason: speechText.trim()
        ? "دُمجت كلمات النص المرئي مع تفريغ الصوت المحلي لمطابقة الفئة."
        : "تطابقت كلمات من النص المرئي المحلي مع كلمات الفئة.",
      frameSimilarity,
      extractedText,
      speechText,
    };
  }

  if (frameSimilarity > 95 && combinedText.length === 0) {
    return {
      category: "خلفيات وموسيقى",
      confidence: 0.62,
      reason: "الإطاران متشابهان بأكثر من 95% ولم يُستخرج كلام؛ لا يؤكد ذلك وجود موسيقى.",
      frameSimilarity,
      extractedText,
      speechText,
    };
  }

  return {
    category: null,
    confidence: 0,
    reason: "لا توجد إشارة نصية أو صوتية أو بصرية كافية للتصنيف؛ سيبقى الفيديو في مكانه.",
    frameSimilarity,
    extractedText,
    speechText,
  };
}

export function isVideoMediaType(mediaType: string): boolean {
  return mediaType === "video";
}

export function isValidVideoCategory(value: string): value is VideoCategory {
  return (VIDEO_CATEGORIES as readonly string[]).includes(value);
}
