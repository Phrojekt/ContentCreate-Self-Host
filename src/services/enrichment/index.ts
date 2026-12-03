// Barrel + composition root do enriquecimento (leitura do artigo — Bloco 2).
import { logger } from "@/lib/logger";
import type { ImageCandidate, NewsItem } from "@/types";
import type { ArticleExtractor } from "./article-extractor";
import { HttpArticleExtractor } from "./article-extractor";

export { extractArticleBody } from "./article-body";
export type { ArticleExtractor } from "./article-extractor";
export { HttpArticleExtractor } from "./article-extractor";
export type { HttpArticleExtractorOptions } from "./article-extractor";

/** Extrator default (HTTP). */
export function buildArticleExtractor(): ArticleExtractor {
  return new HttpArticleExtractor();
}

/** Tamanho mínimo do artigo extraído para valer a pena trocar pelo resumo. */
const MIN_GAIN_RATIO = 1.2;

/**
 * Enriquece um item com o texto integral do artigo, se a extração render mais
 * conteúdo que o resumo do RSS. Fail-safe: em falha/ganho baixo, devolve o item
 * intacto (mantém o `summary`). Preenche `content` (transiente, não persistido).
 */
export async function enrichWithArticle(
  extractor: ArticleExtractor,
  item: NewsItem,
): Promise<NewsItem> {
  let body: string | null;
  let pageDate: Date | null = null;
  let pageImages: ImageCandidate[] = [];
  if (extractor.extractWithDate) {
    const page = await extractor.extractWithDate(item.url);
    body = page?.body ?? null;
    pageDate = page?.publishedAt ?? null;
    pageImages = page?.images ?? [];
  } else {
    body = await extractor.extract(item.url);
  }
  let base: NewsItem = pageDate ? { ...item, pageDate } : item;
  if (pageImages.length > 0) {
    // Candidatas da página (og:image etc.) somam às do feed (DEC-034).
    base = {
      ...base,
      imageCandidates: [...(item.imageCandidates ?? []), ...pageImages],
    };
  }
  if (!body || body.length < item.summary.length * MIN_GAIN_RATIO) {
    return base;
  }
  logger.info(
    {
      title: item.title,
      summaryLen: item.summary.length,
      contentLen: body.length,
    },
    "Artigo lido (conteúdo enriquecido)",
  );
  return { ...base, content: body };
}
