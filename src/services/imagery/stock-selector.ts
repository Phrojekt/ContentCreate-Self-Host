// Seletor do modo BANCO DE IMAGENS (DEC-043): foto real de banco gratuito, com
// licença de uso comercial e edição, conferida pelo juiz visual e tratada com
// a linguagem editorial da marca. Mesma assinatura (`ImageSelection`) dos
// outros modos: pipeline, backfill e Revisão não mudam.

import { GALLERY_MAX, GALLERY_MIN_ASPECT } from "@/constants/rendering";
import { logger } from "@/lib/logger";
import type { ImageSelection, NewsItem, PostImageChoice } from "@/types";
import { applyBrandLook, pickTexture } from "./brand-look";
import { editorialTreatment, type StockTreatment } from "./editorial-treatment";
import { generatedUrl, saveGenerated } from "./generated-store";
import type { ImageJudge } from "./image-selector";
import { probeImage, type ImageProbe } from "./image-probe";
import type { StockPhoto, StockSource } from "./stock-source";
import type { StockQueryWriter } from "./stock-query";

/** Marcador em `rejected` quando o banco não respondeu (backfill não apaga). */
export const STOCK_UNAVAILABLE = "(banco)";
/** Foto de banco pode vir em resolução original: até 15 MB antes do tratamento. */
const STOCK_MAX_BYTES = 15 * 1024 * 1024;
/** Menor lado aceito: a capa é 1080px. */
const MIN_WIDTH = 900;
const MIN_HEIGHT = 560;
/** Fotos baixadas por imagem final, somando todas as buscas (cada uma passa pelo juiz). */
const MAX_TRIES_PER_IMAGE = 6;
/** Por busca: espalha as tentativas entre as buscas em vez de gastar tudo na primeira. */
const MAX_TRIES_PER_QUERY = 2;
/** Título que denuncia render/arte digital, não fotografia (estética de IA). */
const NOT_A_PHOTO =
  /\b(futuristic|abstract|3d|render(?:ing)?|illustration|vector|concept|digital art|background|wallpaper|hologra\w*|cyber)\b/i;

export interface StockSelectorDeps {
  /** Em ordem de preferência; o primeiro que achar foto vence. */
  sources: StockSource[];
  queries: StockQueryWriter;
  supportCount: number;
  /** "brand" = visual da marca (DEC-044); natural/mono = só correção de cor. */
  treatment?: StockTreatment | "brand";
  /** Pasta das texturas de luz do visual da marca. Ausente/vazia → sem textura. */
  texturesDir?: string;
  judge?: ImageJudge;
  probe?: ImageProbe;
  /** Embaralha as candidatas (botão "nova foto" na Revisão). */
  shuffle?: boolean;
  /**
   * Fotos já usadas em outros posts (compartilhado pela rodada): o acervo
   * gratuito é pequeno e sem isso a mesma foto ilustraria vários posts.
   * O seletor também registra aqui as que escolhe.
   */
  recent?: Set<string>;
  random?: () => number;
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Semente numérica estável a partir do id da foto (textura e giro repetíveis). */
function seedOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Crédito legível: "Foto: Fulano / Pexels (Licença Pexels)". */
export function stockCredit(photo: StockPhoto): string {
  const who = photo.author ? `${photo.author} / ` : "";
  return `Foto: ${who}${photo.provider} (${photo.license})`;
}

async function searchFirst(
  sources: StockSource[],
  query: string,
  landscape: boolean,
): Promise<StockPhoto[]> {
  for (const source of sources) {
    const found = await source.search(query, {
      orientation: landscape ? "landscape" : "any",
      perPage: 15,
    });
    const usable = found.filter(
      (p) =>
        (p.width === 0 || p.width >= MIN_WIDTH) &&
        (p.height === 0 || p.height >= MIN_HEIGHT) &&
        (!landscape ||
          p.width === 0 ||
          p.width / p.height >= GALLERY_MIN_ASPECT),
    );
    if (usable.length > 0) return usable;
  }
  return [];
}

async function pickOne(
  item: NewsItem,
  queries: string[],
  role: "cover" | "support",
  used: Set<string>,
  deps: StockSelectorDeps,
  rejected: { url: string; reason: string }[],
): Promise<PostImageChoice | null> {
  const probe =
    deps.probe ?? ((url) => probeImage(url, { maxBytes: STOCK_MAX_BYTES }));
  const landscape = role === "support";
  let tries = 0;
  for (const query of queries) {
    if (tries >= MAX_TRIES_PER_IMAGE) break;
    let photos = (await searchFirst(deps.sources, query, landscape)).filter(
      (p) => !used.has(p.id),
    );
    photos = photos.filter((p) => !NOT_A_PHOTO.test(p.alt));
    if (deps.shuffle) photos = shuffled(photos, deps.random ?? Math.random);
    let queryTries = 0;
    for (const photo of photos) {
      if (tries >= MAX_TRIES_PER_IMAGE || queryTries >= MAX_TRIES_PER_QUERY) {
        break;
      }
      tries++;
      queryTries++;
      used.add(photo.id);
      const probed = await probe(photo.url);
      if (!probed.ok) {
        rejected.push({ url: photo.url, reason: probed.reason });
        continue;
      }
      const { facts } = probed;
      if (
        facts.animated ||
        (facts.format !== "jpeg" && facts.format !== "png") ||
        (facts.width ?? 0) < MIN_WIDTH ||
        (facts.height ?? 0) < MIN_HEIGHT
      ) {
        rejected.push({ url: photo.url, reason: "arquivo fora do padrão" });
        continue;
      }
      const verdict = deps.judge
        ? await deps.judge.judge({
            data: probed.data,
            title: item.title,
            summary: item.summary,
          })
        : null;
      if (verdict && !verdict.suitable) {
        rejected.push({ url: photo.url, reason: `juiz: ${verdict.reason}` });
        continue;
      }
      const seed = seedOf(photo.id);
      const treated =
        deps.treatment === "brand"
          ? await applyBrandLook(probed.data, {
              seed,
              texture: deps.texturesDir
                ? await pickTexture(deps.texturesDir, seed)
                : null,
            })
          : await editorialTreatment(probed.data, deps.treatment);
      if (!treated) {
        rejected.push({ url: photo.url, reason: "falha no tratamento" });
        continue;
      }
      if (landscape && treated.width / treated.height < GALLERY_MIN_ASPECT) {
        rejected.push({ url: photo.url, reason: "não é paisagem" });
        continue;
      }
      const file = await saveGenerated(treated.data);
      const credit = stockCredit(photo);
      deps.recent?.add(photo.id);
      return {
        url: generatedUrl(file),
        origin: "stock",
        format: "jpeg",
        width: treated.width,
        height: treated.height,
        bytes: treated.data.byteLength,
        score: verdict ? 90 : 70,
        relevance: verdict ? 1 : 0.5,
        judgeReason: verdict ? `${verdict.reason} — ${credit}` : credit,
        alt: photo.alt || item.title,
        credit,
        sourcePage: photo.pageUrl,
        license: photo.license,
      };
    }
  }
  return null;
}

export async function selectStockImage(
  item: NewsItem,
  deps: StockSelectorDeps,
): Promise<ImageSelection> {
  const support = Math.max(0, Math.min(deps.supportCount, GALLERY_MAX));
  const queries = await deps.queries(item, 1 + support);
  // `used` = vistas nesta seleção (inclui reprovadas); `recent` = escolhidas em
  // outros posts. Nenhuma das duas volta.
  const used = new Set<string>(deps.recent ?? []);
  const rejected: { url: string; reason: string }[] = [];
  const judge = deps.judge?.id;

  const cover = await pickOne(item, queries, "cover", used, deps, rejected);
  if (!cover) {
    logger.warn(
      { title: item.title, queries },
      "Banco de imagens sem foto adequada",
    );
    return {
      chosen: null,
      gallery: [],
      rejected: [
        {
          url: STOCK_UNAVAILABLE,
          reason: "banco de imagens sem foto adequada",
        },
        ...rejected.slice(0, 7),
      ],
      ...(judge ? { judge } : {}),
    };
  }
  const gallery: PostImageChoice[] = [];
  for (let i = 0; i < support; i++) {
    // Cada foto de apoio começa por uma busca diferente (variedade).
    const order = [...queries.slice(i + 1), ...queries.slice(0, i + 1)];
    const g = await pickOne(item, order, "support", used, deps, rejected);
    if (g) gallery.push(g);
  }
  return {
    chosen: cover,
    gallery,
    rejected: rejected.slice(0, 8),
    ...(judge ? { judge } : {}),
  };
}
