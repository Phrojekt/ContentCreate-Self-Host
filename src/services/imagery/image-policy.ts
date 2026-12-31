// Política de imagem da capa (DEC-034). Puro: recebe dados, devolve veredito.
//
// Três peneiras, da mais barata à mais cara:
//   1. URL (antes de baixar): formato excluído pela extensão/parâmetro, logo,
//      ícone, pixel de rastreio, placeholder, CDN de rede social.
//   2. Bytes (depois de baixar): formato real, dimensões, proporção, peso.
//   3. Pontuação: origem + resolução + proporção + relevância com a manchete.

import {
  IMAGE_MAX_BYTES,
  IMAGE_MAX_ASPECT,
  IMAGE_MIN_ASPECT,
  IMAGE_MIN_BYTES,
  IMAGE_MIN_HEIGHT,
  IMAGE_MIN_WIDTH,
  IMAGE_TARGET_ASPECT,
} from "@/constants/rendering";
import { isNoScrapeHost } from "@/lib/scrape-policy";
import type {
  ImageCandidate,
  ImageFormat,
  ImageOrigin,
  RasterFormat,
} from "@/types/image";

/** Formatos aceitos na capa. webp/avif/svg/heic/bmp/ico ficam de fora. */
export const ACCEPTED_FORMATS: ReadonlySet<ImageFormat> = new Set<RasterFormat>(
  ["jpeg", "png", "gif"],
);

export function isAcceptedFormat(f: ImageFormat): f is RasterFormat {
  return ACCEPTED_FORMATS.has(f);
}

// WebP NÃO entra aqui: é convertido para JPEG na sonda e no renderer (DEC-039).
const EXCLUDED_EXTENSIONS = /\.(avif|svg|svgz|ico|bmp|heic|heif|tiff?)$/i;
/** Parâmetros de CDN que FORÇAM um formato excluído (imgix, Cloudinary, WP…). */
const FORCED_FORMAT_PARAM =
  /(?:^|[?&])(?:fm|format|output|f|ext)=(?:avif|svg)(?:&|$)/i;
const CLOUDINARY_FORCED = /\/f_avif[,/]/i;
/**
 * Caminhos que quase nunca são foto editorial: marca do portal, ícones,
 * avatares, placeholders "sem imagem", pixels de rastreio e anúncios.
 */
const NON_EDITORIAL_PATH =
  /(?:^|[/_.-])(?:logo|logotipo|favicon|sprite|icon|icons|avatar|gravatar|placeholder|no[-_]?image|default[-_]?(?:image|thumb|share|og)|og[-_]default|share[-_]default|blank|spacer|pixel|1x1|tracking|beacon|ads?|advert|banner[-_]?ad|doubleclick|badge|emoji)(?:[/_.-]|$)/i;

/**
 * CDNs que negociam o formato por parâmetro de query (imgix `fm=webp`; Thumbor
 * assinado NÃO entra: trocar o formato quebra a assinatura → HTTP 400): pede JPEG da mesma foto em vez de descartá-la (DEC-037).
 */
export function preferRasterUrl(url: string): string {
  return url.replace(
    /([?&](?:fm|format|output|f|ext)=)(?:webp|avif)(?=&|$)/i,
    "$1jpg",
  );
}

/**
 * Peneira 1 — motivo para descartar a URL SEM baixá-la, ou `null` se passa.
 */
export function prefilterImageUrl(candidate: ImageCandidate): string | null {
  let u: URL;
  try {
    u = new URL(candidate.url);
  } catch {
    return "URL inválida";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return "protocolo não suportado";
  }
  if (isNoScrapeHost(u.hostname)) {
    return "imagem de rede social (privacidade e direitos de imagem)";
  }
  const path = decodeURIComponentSafe(u.pathname);
  if (EXCLUDED_EXTENSIONS.test(path)) {
    return `formato excluído pela extensão (${path.split(".").pop()?.toLowerCase()})`;
  }
  if (FORCED_FORMAT_PARAM.test(u.search) || CLOUDINARY_FORCED.test(path)) {
    return "CDN força formato excluído (webp/avif)";
  }
  if (NON_EDITORIAL_PATH.test(path)) {
    return "parece logo/ícone/placeholder, não foto da notícia";
  }
  const { width, height } = candidate;
  if (width !== undefined && height !== undefined && width > 0 && height > 0) {
    if (width < IMAGE_MIN_WIDTH / 2 || height < IMAGE_MIN_HEIGHT / 2) {
      return `pequena demais declarada (${width}×${height})`;
    }
  }
  return null;
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** O que a sonda descobriu ao baixar a imagem. */
export interface ImageFacts {
  format: ImageFormat;
  width: number | null;
  height: number | null;
  bytes: number;
  animated: boolean;
}

/**
 * Peneira 2 — motivo para reprovar a imagem baixada, ou `null` se é válida e
 * funcional para o renderer.
 */
export function evaluateImageFacts(facts: ImageFacts): string | null {
  if (!isAcceptedFormat(facts.format)) {
    return facts.format === "unknown"
      ? "arquivo não é uma imagem reconhecível"
      : `formato real ${facts.format.toUpperCase()} não suportado na capa`;
  }
  if (facts.animated) return "GIF animado (o post usaria um quadro aleatório)";
  if (facts.bytes < IMAGE_MIN_BYTES) {
    return `arquivo pequeno demais (${facts.bytes} bytes) — ícone ou placeholder`;
  }
  if (facts.bytes > IMAGE_MAX_BYTES) return "arquivo pesado demais";
  if (!facts.width || !facts.height) {
    return "não foi possível ler as dimensões (arquivo corrompido?)";
  }
  if (facts.width < IMAGE_MIN_WIDTH || facts.height < IMAGE_MIN_HEIGHT) {
    return `resolução baixa (${facts.width}×${facts.height}) — ficaria borrada em 1080px`;
  }
  const aspect = facts.width / facts.height;
  if (aspect < IMAGE_MIN_ASPECT || aspect > IMAGE_MAX_ASPECT) {
    return `proporção extrema (${aspect.toFixed(2)}:1) — o recorte perderia o assunto`;
  }
  return null;
}

/** Peso da origem: og:image é escolhida pelo editor para compartilhamento. */
const ORIGIN_WEIGHT: Record<ImageOrigin, number> = {
  og: 30,
  jsonld: 26,
  twitter: 24,
  feed: 20,
  article: 16,
  link: 12,
  generated: 30,
  stock: 28,
  upload: 30,
};

/** Palavras vazias (PT/EN) ignoradas na relevância. */
const STOPWORDS = new Set(
  (
    "a o as os de da do das dos e em no na nos nas um uma uns umas para por com sem que " +
    "se sua seu suas seus ao aos à às mais menos como sobre entre após ante até " +
    "the of and to in on for with from by at is are was were be an its this that " +
    "image imagem foto photo jpg jpeg png gif img cdn wp content uploads upload files " +
    "large medium small thumb thumbnail crop resize scaled original"
  ).split(/\s+/),
);

/** Termos significativos (sem acento, minúsculos, ≥ 3 letras, sem stopword). */
export function relevanceTokens(text: string): Set<string> {
  const normalized = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return new Set(
    normalized
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !/^\d+$/.test(t)),
  );
}

/**
 * 0–1: quanto o texto alternativo + o nome do arquivo conversam com a
 * manchete. Sem sinal (alt ausente, arquivo "IMG_1234.jpg") = 0, o que NÃO
 * reprova — só deixa de somar pontos.
 */
export function imageRelevance(
  candidate: ImageCandidate,
  title: string,
): number {
  const titleTokens = relevanceTokens(title);
  if (titleTokens.size === 0) return 0;
  let fileName = "";
  try {
    fileName =
      decodeURIComponentSafe(new URL(candidate.url).pathname)
        .split("/")
        .pop()
        ?.replace(/\.[a-z0-9]+$/i, "") ?? "";
  } catch {
    // URL inválida já foi barrada na peneira 1.
  }
  const imageTokens = relevanceTokens(`${candidate.alt ?? ""} ${fileName}`);
  if (imageTokens.size === 0) return 0;
  let hits = 0;
  for (const t of titleTokens) if (imageTokens.has(t)) hits++;
  // Normaliza pelo menor dos dois: 2 termos certeiros num alt curto já contam.
  return Math.min(1, hits / Math.min(titleTokens.size, imageTokens.size, 4));
}

/**
 * Peneira 3 — pontuação 0–100 de uma imagem JÁ validada.
 * Origem (≤30) + resolução (≤30) + proporção (≤20) + relevância (≤20).
 */
export function scoreImage(
  candidate: ImageCandidate,
  dims: { width: number; height: number },
  relevance: number,
): number {
  const origin = ORIGIN_WEIGHT[candidate.origin];
  const area = dims.width * dims.height;
  const resolution = 30 * Math.min(1, area / (1200 * 675));
  const aspect = dims.width / dims.height;
  const aspectDistance =
    Math.abs(Math.log(aspect / IMAGE_TARGET_ASPECT)) /
    Math.log(IMAGE_MAX_ASPECT / IMAGE_TARGET_ASPECT);
  const aspectFit = 20 * Math.max(0, 1 - aspectDistance);
  return Math.round(origin + resolution + aspectFit + 20 * relevance);
}

/** Pré-ordem das candidatas (antes de baixar): origem + tamanho declarado. */
export function preScore(candidate: ImageCandidate): number {
  const declared =
    candidate.width && candidate.height
      ? Math.min(1, (candidate.width * candidate.height) / (1200 * 675)) * 10
      : 5;
  return ORIGIN_WEIGHT[candidate.origin] + declared;
}

/**
 * Chave da FOTO (não do arquivo): ignora host `www`, query e os sufixos de
 * redimensionamento de CMS (`-1200x630`, `_400x300`, `-scaled`, `-e1699999`),
 * para que variantes do mesmo arquivo não virem "duas fotos" na galeria.
 */
export function imageKey(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname
      .toLowerCase()
      .replace(/[-_]\d{2,4}x\d{2,4}(?=\.[a-z0-9]+$)/, "")
      .replace(/-(scaled|e\d{6,})(?=\.[a-z0-9]+$)/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}
