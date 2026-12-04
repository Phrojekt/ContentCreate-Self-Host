// Bancos de imagem gratuitos (DEC-043): foto REAL, com licença que permite uso
// comercial e edição, no lugar da foto do portal (direito de imagem) e da
// ilustração por IA (estética artificial). Tudo atrás de `StockSource`.
//   - Openverse (sem chave): só CC0 e domínio público — sem atribuição exigida.
//   - Pexels (chave gratuita): licença Pexels — uso livre, edição permitida.
// O parsing das respostas é puro (testável); a busca é I/O e nunca lança.

import { logger } from "@/lib/logger";

export type StockOrientation = "landscape" | "any";

/** Uma foto do banco, ainda não baixada. */
export interface StockPhoto {
  /** Id estável no banco (evita repetir a mesma foto no carrossel). */
  id: string;
  /** URL do arquivo (já no tamanho bom para 1080px, quando o banco deixa escolher). */
  url: string;
  /** Página da foto no banco (crédito e conferência da licença). */
  pageUrl: string;
  width: number;
  height: number;
  /** Descrição/título da foto (sinal de relevância). */
  alt: string;
  author: string;
  /** Nome do banco para crédito ("Pexels", "Openverse/StockSnap"…). */
  provider: string;
  /** Licença legível ("CC0", "Domínio público", "Licença Pexels"). */
  license: string;
}

export interface StockSource {
  readonly id: string;
  search(
    query: string,
    options: { orientation: StockOrientation; perPage: number },
  ): Promise<StockPhoto[]>;
}

/** User-Agent genérico (sem dado pessoal): APIs públicas pedem identificação. */
export const STOCK_USER_AGENT = "ContentCreate/0.1 (news-to-post pipeline)";
const SEARCH_TIMEOUT_MS = 15_000;

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

const OPENVERSE_LICENSE: Record<string, string> = {
  cc0: "CC0",
  pdm: "Domínio público",
};

/** Resposta da Openverse → fotos utilizáveis (só jpg/png, CC0/PDM). */
export function parseOpenverse(body: unknown): StockPhoto[] {
  const results = (body as { results?: unknown[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  const out: StockPhoto[] = [];
  for (const raw of results) {
    const r = raw as Record<string, unknown>;
    const license = OPENVERSE_LICENSE[str(r["license"])];
    const url = str(r["url"]);
    if (!license || !/^https:\/\//.test(url)) continue;
    if (/\.svg($|\?)/i.test(url)) continue;
    const source = str(r["source"]) || str(r["provider"]);
    out.push({
      id: `openverse:${str(r["id"])}`,
      url,
      pageUrl: str(r["foreign_landing_url"]) || url,
      width: num(r["width"]),
      height: num(r["height"]),
      alt: str(r["title"]),
      author: str(r["creator"]),
      provider: source ? `Openverse/${source}` : "Openverse",
      license,
    });
  }
  return out;
}

/**
 * Só acervos de BANCO DE IMAGEM (fotos posadas/produzidas para uso livre).
 * Wikimedia e Flickr ficam de fora: são fotos pessoais e documentais, com gente
 * identificável, e bloqueiam download direto (403/429).
 */
export const OPENVERSE_STOCK_SOURCES = "stocksnap,rawpixel,nappy";

export class OpenverseSource implements StockSource {
  readonly id = "openverse";
  constructor(
    private readonly options: {
      fetchFn?: typeof fetch;
      baseUrl?: string;
      sources?: string;
    } = {},
  ) {}

  async search(
    query: string,
    options: { orientation: StockOrientation; perPage: number },
  ): Promise<StockPhoto[]> {
    const params = new URLSearchParams({
      q: query,
      license: "cc0,pdm",
      extension: "jpg,png",
      mature: "false",
      source: this.options.sources ?? OPENVERSE_STOCK_SOURCES,
      page_size: String(Math.min(20, options.perPage)),
    });
    if (options.orientation === "landscape") params.set("aspect_ratio", "wide");
    const base = this.options.baseUrl ?? "https://api.openverse.org";
    const body = await getJson(
      `${base}/v1/images/?${params}`,
      {},
      this.options.fetchFn,
    );
    return body === null ? [] : parseOpenverse(body);
  }
}

/** Resposta do Pexels → fotos (arquivo redimensionado pelo CDN para 1600px). */
export function parsePexels(body: unknown): StockPhoto[] {
  const photos = (body as { photos?: unknown[] } | null)?.photos;
  if (!Array.isArray(photos)) return [];
  const out: StockPhoto[] = [];
  for (const raw of photos) {
    const p = raw as Record<string, unknown>;
    const src = (p["src"] ?? {}) as Record<string, unknown>;
    const original = str(src["original"]);
    if (!/^https:\/\//.test(original)) continue;
    const sep = original.includes("?") ? "&" : "?";
    out.push({
      id: `pexels:${num(p["id"])}`,
      url: `${original}${sep}auto=compress&cs=tinysrgb&w=1600`,
      pageUrl: str(p["url"]),
      width: num(p["width"]),
      height: num(p["height"]),
      alt: str(p["alt"]),
      author: str(p["photographer"]),
      provider: "Pexels",
      license: "Licença Pexels",
    });
  }
  return out;
}

export class PexelsSource implements StockSource {
  readonly id = "pexels";
  constructor(
    private readonly options: { apiKey: string; fetchFn?: typeof fetch },
  ) {}

  async search(
    query: string,
    options: { orientation: StockOrientation; perPage: number },
  ): Promise<StockPhoto[]> {
    const params = new URLSearchParams({
      query,
      per_page: String(Math.min(40, options.perPage)),
      size: "large",
    });
    if (options.orientation === "landscape") {
      params.set("orientation", "landscape");
    }
    const body = await getJson(
      `https://api.pexels.com/v1/search?${params}`,
      { Authorization: this.options.apiKey },
      this.options.fetchFn,
    );
    return body === null ? [] : parsePexels(body);
  }
}

/**
 * Resposta do Pixabay → fotos (`largeImageURL`, 1280px). Descarta o que o
 * próprio banco marca como gerado por IA: o objetivo é foto de verdade.
 */
export function parsePixabay(body: unknown): StockPhoto[] {
  const hits = (body as { hits?: unknown[] } | null)?.hits;
  if (!Array.isArray(hits)) return [];
  const out: StockPhoto[] = [];
  for (const raw of hits) {
    const h = raw as Record<string, unknown>;
    const url = str(h["largeImageURL"]);
    const tags = str(h["tags"]);
    if (!/^https:\/\//.test(url)) continue;
    if (/\bai[- ]generated\b|\bgenerative\b/i.test(tags)) continue;
    out.push({
      id: `pixabay:${num(h["id"])}`,
      url,
      pageUrl: str(h["pageURL"]),
      width: num(h["imageWidth"]),
      height: num(h["imageHeight"]),
      // Pixabay devolve dezenas de tags: as primeiras bastam como descrição.
      alt: tags.split(",").slice(0, 6).join(",").trim(),
      author: str(h["user"]),
      provider: "Pixabay",
      license: "Licença Pixabay",
    });
  }
  return out;
}

export class PixabaySource implements StockSource {
  readonly id = "pixabay";
  constructor(
    private readonly options: { apiKey: string; fetchFn?: typeof fetch },
  ) {}

  async search(
    query: string,
    options: { orientation: StockOrientation; perPage: number },
  ): Promise<StockPhoto[]> {
    const params = new URLSearchParams({
      key: this.options.apiKey,
      q: query,
      image_type: "photo",
      safesearch: "true",
      min_width: "900",
      per_page: String(Math.max(3, Math.min(50, options.perPage))),
    });
    if (options.orientation === "landscape") {
      params.set("orientation", "horizontal");
    }
    const body = await getJson(
      `https://pixabay.com/api/?${params}`,
      {},
      this.options.fetchFn,
    );
    return body === null ? [] : parsePixabay(body);
  }
}

async function getJson(
  url: string,
  headers: Record<string, string>,
  fetchFn: typeof fetch = fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": STOCK_USER_AGENT,
        ...headers,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    logger.warn(
      {
        host: new URL(url).hostname,
        err: err instanceof Error ? err.message : String(err),
      },
      "Banco de imagens indisponível nesta busca",
    );
    return null;
  } finally {
    clearTimeout(timer);
  }
}
