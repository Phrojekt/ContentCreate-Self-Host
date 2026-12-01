import type { PostFormat } from "@/types";

/** Dimensões por formato (px). Instagram: quadrado 1:1 e retrato 4:5. */
export const DIMENSIONS: Record<PostFormat, { width: number; height: number }> =
  {
    square: { width: 1080, height: 1080 },
    portrait: { width: 1080, height: 1350 },
  };

export const DEFAULT_FORMAT: PostFormat = "square";

/** Limite de slides do carrossel do Instagram. */
export const CAROUSEL_MAX_SLIDES = 10;

/** Máximo de caracteres por slide de corpo (acima disso, quebra em outro slide). */
export const SLIDE_BODY_MAX_CHARS = 200;

// Guardas do prefetch da imagem de fundo (robustez — imagem ruim não quebra).
export const IMAGE_FETCH_TIMEOUT_MS = 8_000;
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Formatos de raster que o resvg (via Satori) decodifica de forma confiável
 * ao embutir a imagem de fundo como data URI. `webp`/`avif` (comuns em CDNs de
 * notícias — inclusive em itens vindos de busca por API) não têm decoder
 * garantido no resvg: em vez de falhar, o layer sai corrompido/em branco por
 * cima do texto ("capa quebrada"). Fora desta lista, cai para fundo sólido.
 */
export const SUPPORTED_BACKGROUND_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
]);
