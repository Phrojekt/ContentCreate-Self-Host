// Leitura do relatório da imagem da capa (`NewsItem.imageMeta`, DEC-034) para
// a Revisão. Puro e fail-safe: JSON ausente/corrompido vira "não verificada".

import type { ImageOrigin, RasterFormat } from "@/types/image";

export interface CoverImageInfo {
  /** URL usada na capa; null = capa sem foto. */
  url: string | null;
  /** false = notícia anterior à camada de imagem (foto do feed sem validação). */
  checked: boolean;
  /** Escolhida/removida à mão na Revisão. */
  manual: boolean;
  format: RasterFormat | null;
  width: number | null;
  height: number | null;
  origin: ImageOrigin | null;
  score: number | null;
  judgeReason: string | null;
  rejected: { url: string; reason: string }[];
}

/** Rótulo de tela da origem da imagem. */
export const IMAGE_ORIGIN_LABEL: Record<ImageOrigin, string> = {
  og: "imagem de compartilhamento",
  jsonld: "dados da matéria",
  twitter: "cartão social",
  feed: "feed RSS",
  article: "corpo da matéria",
  link: "imagem indicada",
};

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function coverImageInfo(
  imageUrl: string | null,
  imageMeta: string | null,
): CoverImageInfo {
  const base: CoverImageInfo = {
    url: imageUrl,
    checked: false,
    manual: false,
    format: null,
    width: null,
    height: null,
    origin: null,
    score: null,
    judgeReason: null,
    rejected: [],
  };
  if (!imageMeta) return base;
  let meta: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(imageMeta);
    if (!parsed || typeof parsed !== "object") return base;
    meta = parsed as Record<string, unknown>;
  } catch {
    return base;
  }
  const chosen =
    meta["chosen"] && typeof meta["chosen"] === "object"
      ? (meta["chosen"] as Record<string, unknown>)
      : null;
  const rejected = Array.isArray(meta["rejected"])
    ? meta["rejected"].flatMap((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        const url = str(o["url"]);
        const reason = str(o["reason"]);
        return url && reason ? [{ url, reason }] : [];
      })
    : [];
  // Só confia nos detalhes se descrevem a imagem que está de fato na capa.
  const sameImage = chosen !== null && str(chosen["url"]) === imageUrl;
  return {
    ...base,
    checked: true,
    manual: meta["manual"] === true,
    rejected,
    ...(sameImage
      ? {
          format: str(chosen["format"]) as RasterFormat | null,
          width: num(chosen["width"]),
          height: num(chosen["height"]),
          origin: str(chosen["origin"]) as ImageOrigin | null,
          score: num(chosen["score"]),
          judgeReason: str(chosen["judgeReason"]),
        }
      : {}),
  };
}
