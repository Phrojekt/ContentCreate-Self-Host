// Reprocessa as fotos (capa + galeria dos slides internos) dos rascunhos
// PENDENTES criados antes da camada de imagem (DEC-034/DEC-037).
//
//   npx tsx scripts/backfill-images.ts           # mostra o que faria (não grava)
//   npx tsx scripts/backfill-images.ts --apply   # grava
//   npx tsx scripts/backfill-images.ts --apply --force   # refaz até os já verificados
//   npx tsx scripts/backfill-images.ts --apply --force --foreign   # só quem ainda não tem capa própria
//   ... --marca <id>                            # outra marca (padrão: a de fábrica)
//
// Aprovados NÃO entram: os arquivos exportados já foram gerados e a foto nova
// não os alteraria (devolva à revisão para refazer).

import "dotenv/config";

import { getEffectiveSettings } from "../src/services/settings/settings-store";
import { brandFromArgsOrDefault } from "./brand-arg";
import { prisma } from "../src/lib/prisma";
import {
  backfillImages,
  type BackfillTarget,
} from "../src/services/imagery/backfill";
import { buildImageSelector } from "../src/services/imagery";
import { HttpArticleExtractor } from "../src/services/enrichment/article-extractor";
import { saveNewsItemImage } from "../src/services/storage/news-item-store";

async function main() {
  const apply = process.argv.includes("--apply");
  const force = process.argv.includes("--force");
  const foreignOnly = process.argv.includes("--foreign");
  const brandId = await brandFromArgsOrDefault();
  const { imagery } = await getEffectiveSettings(brandId);
  const extractor = new HttpArticleExtractor();

  const summary = await backfillImages({
    force,
    targets: async (): Promise<BackfillTarget[]> => {
      const rows = await prisma.draft.findMany({
        where: { brandId, status: "PENDING" },
        include: { newsItem: true },
        orderBy: { createdAt: "desc" },
      });
      return rows
        .filter(
          (r) =>
            !foreignOnly || !r.newsItem.imageUrl?.startsWith("/api/generated/"),
        )
        .map((r) => ({
          draftId: r.id,
          newsItemId: r.newsItemId,
          title: r.shortTitle,
          url: r.newsItem.url,
          summary: r.newsItem.summary,
          source: r.newsItem.source,
          publishedAt: r.newsItem.publishedAt,
          imageUrl: r.newsItem.imageUrl,
          imageMeta: r.newsItem.imageMeta,
        }));
    },
    pageCandidates: async (url) =>
      (await extractor.extractPage(url))?.imageCandidates ?? [],
    select: buildImageSelector(imagery),
    ...(apply ? { save: saveNewsItemImage } : {}),
    onItem: (r) => {
      const tag =
        r.action === "skipped" ? "pulou" : r.cover ? "capa ok" : "sem capa";
      console.log(
        `[${tag}] +${r.galleryCount} internas · ${r.rejectedCount} descartadas · ${r.title.slice(0, 60)}${r.reason ? ` (${r.reason})` : ""}`,
      );
    },
  });

  console.log(
    `\n${apply ? "Gravado" : "Simulação (use --apply)"}: ${summary.total} rascunhos, ${summary.updated} reprocessados, ${summary.skipped} pulados — ${summary.withCover} com capa, ${summary.withGallery} com fotos internas.`,
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
