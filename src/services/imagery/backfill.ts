// Reprocessa as fotos de rascunhos criados ANTES da camada de imagem (DEC-037):
// relê a matéria, valida de novo e grava capa + galeria. Escolha manual da
// capa (feita na Revisão) é respeitada — só a galeria é completada.

import { galleryOf } from "@/lib/cover-image";
import { isNoScrapeUrl } from "@/lib/scrape-policy";
import type { ImageCandidate, ImageSelection, NewsItem } from "@/types";
import { imageKey } from "./image-policy";
import { imageMetaOf } from "./image-selector";
import { STOCK_UNAVAILABLE } from "./stock-selector";

export interface BackfillTarget {
  draftId: string;
  newsItemId: string;
  title: string;
  url: string;
  summary: string;
  source: string;
  publishedAt: Date;
  imageUrl: string | null;
  imageMeta: string | null;
}

export interface BackfillDeps {
  targets: () => Promise<BackfillTarget[]>;
  pageCandidates: (url: string) => Promise<ImageCandidate[]>;
  select: (item: NewsItem) => Promise<ImageSelection>;
  /** Ausente → simulação (não grava). */
  save?: (
    newsItemId: string,
    imageUrl: string | null,
    imageMeta: unknown,
  ) => Promise<void>;
  /** Reprocessa também o que já tem galeria. */
  force?: boolean;
  onItem?: (r: BackfillItemResult) => void;
}

export interface BackfillItemResult {
  draftId: string;
  title: string;
  action: "updated" | "gallery-only" | "skipped";
  reason?: string;
  cover: string | null;
  galleryCount: number;
  rejectedCount: number;
}

export interface BackfillSummary {
  total: number;
  updated: number;
  skipped: number;
  withCover: number;
  withGallery: number;
}

function parse(meta: string | null): Record<string, unknown> {
  try {
    const p: unknown = meta ? JSON.parse(meta) : {};
    return p && typeof p === "object" ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Precisa de reprocesso? Sem relatório, ou relatório de antes da galeria. */
export function needsImageRefresh(imageMeta: string | null): boolean {
  if (!imageMeta) return true;
  return !("gallery" in parse(imageMeta));
}

export async function backfillImages(
  deps: BackfillDeps,
): Promise<BackfillSummary> {
  const summary: BackfillSummary = {
    total: 0,
    updated: 0,
    skipped: 0,
    withCover: 0,
    withGallery: 0,
  };
  for (const t of await deps.targets()) {
    summary.total++;
    const emit = (r: Omit<BackfillItemResult, "draftId" | "title">) => {
      deps.onItem?.({ draftId: t.draftId, title: t.title, ...r });
      if (r.action === "skipped") summary.skipped++;
      else {
        summary.updated++;
        if (r.cover) summary.withCover++;
        if (r.galleryCount > 0) summary.withGallery++;
      }
    };

    if (!deps.force && !needsImageRefresh(t.imageMeta)) {
      emit({
        action: "skipped",
        reason: "já verificada",
        cover: t.imageUrl,
        galleryCount: galleryOf(t.imageMeta).gallery.length,
        rejectedCount: 0,
      });
      continue;
    }

    const social = isNoScrapeUrl(t.url);
    const pageImages = social ? [] : await deps.pageCandidates(t.url);
    const item: NewsItem = {
      title: t.title,
      summary: t.summary,
      url: t.url,
      canonicalUrl: t.url,
      source: t.source,
      publishedAt: t.publishedAt,
      ...(t.imageUrl ? { imageUrl: t.imageUrl } : {}),
      imageCandidates: pageImages,
    };
    const selection = await deps.select(item);
    // Gerador de imagens fora do ar (DEC-042): não apaga a imagem que já existe.
    if (
      !selection.chosen &&
      selection.rejected.some(
        (r) => r.url === "(gerada)" || r.url === STOCK_UNAVAILABLE,
      )
    ) {
      emit({
        action: "skipped",
        reason: "gerador de imagens indisponível",
        cover: t.imageUrl,
        galleryCount: galleryOf(t.imageMeta).gallery.length,
        rejectedCount: selection.rejected.length,
      });
      continue;
    }
    const old = parse(t.imageMeta);
    const manual = old["manual"] === true;

    if (manual) {
      // Capa escolhida à mão fica; só completa a galeria sem repeti-la.
      const gallery = selection.gallery.filter(
        (g) => !t.imageUrl || imageKey(g.url) !== imageKey(t.imageUrl),
      );
      await deps.save?.(t.newsItemId, t.imageUrl, { ...old, gallery });
      emit({
        action: "gallery-only",
        cover: t.imageUrl,
        galleryCount: gallery.length,
        rejectedCount: selection.rejected.length,
      });
      continue;
    }

    const meta = imageMetaOf(selection);
    const supportOff = old["supportOff"] === true;
    await deps.save?.(t.newsItemId, selection.chosen?.url ?? null, {
      ...meta,
      ...(supportOff ? { supportOff: true } : {}),
    });
    emit({
      action: "updated",
      cover: selection.chosen?.url ?? null,
      galleryCount: selection.gallery.length,
      rejectedCount: selection.rejected.length,
    });
  }
  return summary;
}
