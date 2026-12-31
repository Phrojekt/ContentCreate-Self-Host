import type { NewsItem as DbNewsItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { NewsItem } from "@/types";

/** Persiste (ou ignora se já existe) uma notícia da marca. Devolve o registro do banco. */
export async function saveNewsItem(
  brandId: string,
  item: NewsItem,
): Promise<DbNewsItem> {
  return prisma.newsItem.upsert({
    where: {
      brandId_canonicalUrl: { brandId, canonicalUrl: item.canonicalUrl },
    },
    update: {},
    create: {
      brandId,
      title: item.title,
      summary: item.summary,
      url: item.url,
      canonicalUrl: item.canonicalUrl,
      source: item.source,
      publishedAt: item.publishedAt,
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    },
  });
}

/** Filtra os itens cujas URLs canônicas a marca já processou em rodadas anteriores. */
export async function filterAlreadyProcessed(
  brandId: string,
  items: NewsItem[],
): Promise<NewsItem[]> {
  if (items.length === 0) return [];
  const urls = items.map((i) => i.canonicalUrl);
  const processed = await prisma.processedUrl.findMany({
    where: { brandId, canonicalUrl: { in: urls } },
    select: { canonicalUrl: true },
  });
  const processedSet = new Set(processed.map((p) => p.canonicalUrl));
  return items.filter((i) => !processedSet.has(i.canonicalUrl));
}

/** Marca os itens como processados para não repetir em rodadas futuras. */
export async function markAsProcessed(
  brandId: string,
  items: NewsItem[],
): Promise<void> {
  for (const item of items) {
    await prisma.processedUrl.upsert({
      where: {
        brandId_canonicalUrl: { brandId, canonicalUrl: item.canonicalUrl },
      },
      update: {},
      create: { brandId, canonicalUrl: item.canonicalUrl },
    });
  }
}

/**
 * Grava a imagem escolhida pela camada de imagem (DEC-034). Sem escolhida,
 * ZERA `imageUrl`: a do feed não passou na validação (webp, logo, pequena…)
 * e não pode chegar ao renderer.
 */
export async function saveNewsItemImage(
  newsItemId: string,
  imageUrl: string | null,
  imageMeta: unknown,
): Promise<void> {
  await prisma.newsItem.update({
    where: { id: newsItemId },
    data: { imageUrl, imageMeta: JSON.stringify(imageMeta) },
  });
}
