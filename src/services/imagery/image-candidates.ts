// Extração das imagens candidatas a capa a partir do HTML do artigo (DEC-034).
// Puro: recebe HTML + URL da página, devolve candidatas (ainda não validadas).

import type { ImageCandidate } from "@/types/image";

/** Teto de <img> do corpo do artigo consideradas (as primeiras costumam ser a principal). */
const MAX_ARTICLE_IMAGES = 6;

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x2F;/gi, "/")
    .trim();
}

/** Resolve URL relativa/protocol-relative contra a página; `null` se inválida. */
function absolutize(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const value = decodeEntities(raw);
  if (!value || value.startsWith("data:")) return null;
  try {
    const u = new URL(value, baseUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** Todos os `content` de metas com a chave (property= ou name=), em ordem. */
function metaAll(html: string, key: string): string[] {
  const out: string[] = [];
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const re of [
    new RegExp(
      `<meta[^>]+(?:property|name|itemprop)=["']${esc}["'][^>]*content=["']([^"']+)["']`,
      "gi",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${esc}["']`,
      "gi",
    ),
  ]) {
    for (const m of html.matchAll(re)) if (m[1]) out.push(m[1]);
  }
  return out;
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag);
  return m?.[1];
}

function intAttr(tag: string, name: string): number | undefined {
  const n = Number.parseInt(attr(tag, name) ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Maior variante declarada num `srcset` ("a.jpg 400w, b.jpg 1200w"). */
function largestFromSrcset(srcset: string | undefined): string | undefined {
  if (!srcset) return undefined;
  let best: { url: string; w: number } | undefined;
  for (const part of srcset.split(",")) {
    const [url, size] = part.trim().split(/\s+/);
    if (!url) continue;
    const w = Number.parseFloat(size ?? "0") || 0;
    if (!best || w > best.w) best = { url, w };
  }
  return best?.url;
}

/** Coleta recursiva do campo `image` do JSON-LD (string | {url} | array). */
function jsonLdImages(node: unknown, out: string[], depth = 0): void {
  if (!node || typeof node !== "object" || depth > 6) return;
  if (Array.isArray(node)) {
    for (const child of node) jsonLdImages(child, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  const image = obj["image"] ?? obj["thumbnailUrl"];
  const push = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object" && "url" in v) {
      const url = (v as { url?: unknown }).url;
      if (typeof url === "string") out.push(url);
    }
  };
  if (Array.isArray(image)) image.forEach(push);
  else push(image);
  for (const [k, v] of Object.entries(obj)) {
    // Logo do publisher NÃO é foto da notícia.
    if (k === "publisher" || k === "logo" || k === "author") continue;
    if (v && typeof v === "object") jsonLdImages(v, out, depth + 1);
  }
}

/**
 * Candidatas, da mais curada para a menos: og:image (com dimensões declaradas),
 * JSON-LD, twitter:image, <link rel="image_src"> e as primeiras <img> do
 * <article> (com alt, srcset e lazy-load `data-src`).
 */
export function extractImageCandidates(
  html: string,
  pageUrl: string,
): ImageCandidate[] {
  const out: ImageCandidate[] = [];
  const add = (c: ImageCandidate | null) => {
    if (c) out.push(c);
  };
  const ogAlt = metaAll(html, "og:image:alt")[0];
  const ogW = Number.parseInt(metaAll(html, "og:image:width")[0] ?? "", 10);
  const ogH = Number.parseInt(metaAll(html, "og:image:height")[0] ?? "", 10);

  const ogUrls = [
    ...metaAll(html, "og:image:secure_url"),
    ...metaAll(html, "og:image"),
    ...metaAll(html, "og:image:url"),
  ];
  ogUrls.forEach((raw, i) => {
    const url = absolutize(raw, pageUrl);
    if (!url) return;
    add({
      url,
      origin: "og",
      ...(ogAlt ? { alt: decodeEntities(ogAlt) } : {}),
      // Dimensões declaradas valem para a primeira og:image.
      ...(i === 0 && ogW > 0 && ogH > 0 ? { width: ogW, height: ogH } : {}),
    });
  });

  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const urls: string[] = [];
      jsonLdImages(JSON.parse(m[1] ?? ""), urls);
      for (const raw of urls) {
        const url = absolutize(raw, pageUrl);
        if (url) add({ url, origin: "jsonld" });
      }
    } catch {
      // JSON-LD malformado — ignora o bloco.
    }
  }

  const twAlt = metaAll(html, "twitter:image:alt")[0];
  for (const raw of [
    ...metaAll(html, "twitter:image"),
    ...metaAll(html, "twitter:image:src"),
  ]) {
    const url = absolutize(raw, pageUrl);
    if (url) {
      add({
        url,
        origin: "twitter",
        ...(twAlt ? { alt: decodeEntities(twAlt) } : {}),
      });
    }
  }

  for (const m of html.matchAll(/<link[^>]+rel=["']image_src["'][^>]*>/gi)) {
    const url = absolutize(attr(m[0], "href"), pageUrl);
    if (url) add({ url, origin: "link" });
  }

  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1];
  if (article) {
    let count = 0;
    for (const m of article.matchAll(/<img\b[^>]*>/gi)) {
      if (count >= MAX_ARTICLE_IMAGES) break;
      const tag = m[0];
      const raw =
        largestFromSrcset(attr(tag, "srcset") ?? attr(tag, "data-srcset")) ??
        attr(tag, "data-src") ??
        attr(tag, "data-lazy-src") ??
        attr(tag, "src");
      const url = absolutize(raw, pageUrl);
      if (!url) continue;
      const alt = attr(tag, "alt");
      const width = intAttr(tag, "width");
      const height = intAttr(tag, "height");
      add({
        url,
        origin: "article",
        ...(alt ? { alt: decodeEntities(alt) } : {}),
        ...(width && height ? { width, height } : {}),
      });
      count++;
    }
  }

  return out;
}
