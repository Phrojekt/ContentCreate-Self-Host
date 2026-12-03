// Seleção da imagem da capa (DEC-034): junta as candidatas da notícia, peneira,
// baixa as mais promissoras, valida pelos bytes, pontua e (opcional) pede um
// parecer visual. Devolve UMA imagem garantidamente renderizável — ou nenhuma,
// e o estilo cai no layout sem foto (que já é desenhado para isso).

import {
  IMAGE_MAX_JUDGED,
  IMAGE_MAX_PROBES,
  IMAGE_MIN_SCORE,
} from "@/constants/rendering";
import { logger } from "@/lib/logger";
import type {
  ImageCandidate,
  ImageSelection,
  NewsItem,
  PostImageChoice,
} from "@/types";
import {
  evaluateImageFacts,
  imageKey,
  imageRelevance,
  isAcceptedFormat,
  preScore,
  prefilterImageUrl,
  scoreImage,
} from "./image-policy";
import { probeImage, type ImageProbe } from "./image-probe";

/**
 * Juiz visual opcional (ex.: modelo multimodal local). Responde se a imagem
 * serve de capa PARA ESTA notícia. `null` = não conseguiu avaliar (fail-safe:
 * vale o veredito heurístico).
 */
export interface ImageJudge {
  readonly id: string;
  judge(input: {
    data: Buffer;
    title: string;
    summary: string;
  }): Promise<{ suitable: boolean; reason: string } | null>;
}

export interface SelectImageDeps {
  probe?: ImageProbe;
  judge?: ImageJudge;
  maxProbes?: number;
  minScore?: number;
}

/** Todas as candidatas da notícia, sem repetição, na ordem de promessa. */
export function gatherCandidates(item: NewsItem): ImageCandidate[] {
  const all: ImageCandidate[] = [...(item.imageCandidates ?? [])];
  if (item.imageUrl && !all.some((c) => c.url === item.imageUrl)) {
    all.push({ url: item.imageUrl, origin: "feed" });
  }
  const sorted = [...all].sort((a, b) => preScore(b) - preScore(a));
  const seen = new Map<string, ImageCandidate>();
  for (const c of sorted) {
    const key = imageKey(c.url);
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, c);
    } else if (!prev.alt && c.alt) {
      // Mesma imagem: guarda a origem mais forte, mas aproveita o alt da outra.
      seen.set(key, { ...prev, alt: c.alt });
    }
  }
  return [...seen.values()];
}

/** Imagem validada + bytes (para o juiz visual). */
export interface RankedImage {
  choice: PostImageChoice;
  data: Buffer;
}

/**
 * Peneira, baixa, valida e pontua as candidatas da notícia. Devolve as válidas
 * em ordem de nota e o motivo de cada descarte. Nunca lança. Base da seleção
 * automática (`selectPostImage`) e da troca manual na Revisão (DEC-034).
 */
export async function rankPostImages(
  item: NewsItem,
  deps: Omit<SelectImageDeps, "judge"> = {},
): Promise<{ valid: RankedImage[]; rejected: ImageSelection["rejected"] }> {
  const probe = deps.probe ?? ((url: string) => probeImage(url));
  const maxProbes = deps.maxProbes ?? IMAGE_MAX_PROBES;
  const minScore = deps.minScore ?? IMAGE_MIN_SCORE;
  const rejected: ImageSelection["rejected"] = [];

  const viable: ImageCandidate[] = [];
  for (const c of gatherCandidates(item)) {
    const reason = prefilterImageUrl(c);
    if (reason) rejected.push({ url: c.url, reason });
    else viable.push(c);
  }

  const toProbe = viable.slice(0, maxProbes);
  for (const c of viable.slice(maxProbes)) {
    rejected.push({ url: c.url, reason: "não avaliada (limite de downloads)" });
  }

  const probed = await Promise.all(
    toProbe.map(async (c) => ({ c, result: await probe(c.url) })),
  );

  const valid: RankedImage[] = [];
  for (const { c, result } of probed) {
    if (!result.ok) {
      rejected.push({ url: c.url, reason: result.reason });
      continue;
    }
    const problem = evaluateImageFacts(result.facts);
    const { format, width, height, bytes } = result.facts;
    if (problem || !isAcceptedFormat(format) || !width || !height) {
      rejected.push({ url: c.url, reason: problem ?? "inválida" });
      continue;
    }
    const relevance = imageRelevance(c, item.title);
    const score = scoreImage(c, { width, height }, relevance);
    if (score < minScore) {
      rejected.push({ url: c.url, reason: `nota baixa (${score}/100)` });
      continue;
    }
    valid.push({
      data: result.data,
      choice: {
        url: c.url,
        origin: c.origin,
        format,
        width,
        height,
        bytes,
        score,
        relevance: Math.round(relevance * 100) / 100,
      },
    });
  }
  valid.sort((a, b) => b.choice.score - a.choice.score);
  return { valid, rejected };
}

/** Escolhe a imagem da capa. Nunca lança. */
export async function selectPostImage(
  item: NewsItem,
  deps: SelectImageDeps = {},
): Promise<ImageSelection> {
  const { valid, rejected } = await rankPostImages(item, deps);

  if (!deps.judge) {
    return { chosen: valid[0]?.choice ?? null, rejected };
  }

  // Juiz visual: só nas melhores (custo), na ordem da nota.
  let judged = 0;
  for (const { choice, data } of valid) {
    if (judged >= IMAGE_MAX_JUDGED) {
      rejected.push({
        url: choice.url,
        reason: "não avaliada pelo juiz visual",
      });
      continue;
    }
    judged++;
    let verdict: Awaited<ReturnType<ImageJudge["judge"]>> = null;
    try {
      verdict = await deps.judge.judge({
        data,
        title: item.title,
        summary: item.summary,
      });
    } catch (err) {
      logger.warn({ err, url: choice.url }, "Juiz visual falhou (fail-safe)");
    }
    if (verdict && !verdict.suitable) {
      rejected.push({
        url: choice.url,
        reason: `juiz visual: ${verdict.reason}`,
      });
      continue;
    }
    return {
      chosen: verdict ? { ...choice, judgeReason: verdict.reason } : choice,
      rejected,
      judge: deps.judge.id,
    };
  }
  return { chosen: null, rejected, judge: deps.judge.id };
}

/** Resumo persistível (JSON) da seleção — mostrado na Revisão. */
export function imageMetaOf(selection: ImageSelection, now = new Date()) {
  return {
    checkedAt: now.toISOString(),
    chosen: selection.chosen,
    rejected: selection.rejected.slice(0, 8),
    ...(selection.judge ? { judge: selection.judge } : {}),
  };
}
