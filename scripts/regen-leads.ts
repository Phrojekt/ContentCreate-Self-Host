// Regera os rascunhos PENDENTES cujo lead ficou fora do padrão (frase inteira ou
// uma palavra só) com o mesmo LLM e verificador da esteira.
//
//   npx tsx scripts/regen-leads.ts           # só mostra quais seriam regerados
//   npx tsx scripts/regen-leads.ts --apply   # regera e grava
//   ... --marca <id>                            # outra marca (padrão: a de fábrica)
//
// Só troca o texto/legenda/hashtags/nota: estilo, imagem e status ficam como
// estão. Rascunhos editados por uma pessoa e aprovados nunca são tocados. A
// nova geração só substitui a antiga se tiver MENOS leads ruins.

import "dotenv/config";

import { brandFromArgsOrDefault } from "./brand-arg";

async function main() {
  const apply = process.argv.includes("--apply");
  const { prisma } = await import("../src/lib/prisma.js");
  const { regenerateLongLeadDrafts } =
    await import("../src/services/pipeline/regen-leads.js");
  const { buildLlm } = await import("../src/services/orchestration/index.js");
  const { buildArticleExtractor, enrichWithArticle } =
    await import("../src/services/enrichment/index.js");
  const { buildEmbeddingProvider } =
    await import("../src/services/embedding/index.js");
  const { replaceDraftOutput } =
    await import("../src/services/storage/draft-store.js");
  const { parseSlideContentArray } =
    await import("../src/lib/slide-content.js");
  const { getEffectiveSettings } =
    await import("../src/services/settings/settings-store.js");
  const { brandProfileOf } = await import("../src/lib/settings-schema.js");
  const { projectConfig } = await import("../config/project.config.js");

  const brandId = await brandFromArgsOrDefault();
  const settings = await getEffectiveSettings(brandId);
  const embedder = projectConfig.memory.enabled
    ? buildEmbeddingProvider()
    : undefined;
  const llm = buildLlm(
    brandId,
    embedder,
    brandProfileOf(settings),
    settings.categories,
  );
  const extractor = buildArticleExtractor();

  const summary = await regenerateLongLeadDrafts({
    apply,
    llm,
    enrich: (item) => enrichWithArticle(extractor, item),
    replace: replaceDraftOutput,
    emit: (line) => console.log(line),
    targets: async () => {
      const rows = await prisma.draft.findMany({
        where: { brandId, status: "PENDING" },
        include: { newsItem: true },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((r) => ({
        draftId: r.id,
        title: r.shortTitle,
        edited: r.editedAt !== null,
        slides: parseSlideContentArray(JSON.parse(r.slides) as unknown),
        qualityScore: r.qualityScore,
        item: {
          title: r.newsItem.title,
          summary: r.newsItem.summary,
          url: r.newsItem.url,
          canonicalUrl: r.newsItem.url,
          source: r.newsItem.source,
          publishedAt: r.newsItem.publishedAt,
        },
      }));
    },
  });

  console.log(
    `\n${apply ? "Concluído" : "Simulação"}: ${summary.inspected} pendentes, ` +
      `${summary.needed} com lead fora do padrão, ${summary.replaced} regerados, ` +
      `${summary.keptOld} mantidos, ${summary.failed} falhas.`,
  );
  await prisma.$disconnect();
}

main().catch((err: unknown) => {
  console.error("Falhou:", err instanceof Error ? err.message : err);
  process.exit(1);
});
