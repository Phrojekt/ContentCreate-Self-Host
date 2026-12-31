// Remove slides repetidos de rascunhos PENDENTES já gerados (DEC-033): mesmo
// fato contado duas vezes com outras palavras. Mantém o fechamento e um
// mínimo de slides; não mexe na capa nem no texto dos slides que ficam.
//
//   npx tsx scripts/tidy-slides.ts            # só mostra o que sairia
//   npx tsx scripts/tidy-slides.ts --apply    # grava no banco
//   ... --marca <id>                            # outra marca (padrão: a de fábrica)
//
// Não aprova nem publica nada (DEC-011).

import "dotenv/config";

import { brandFromArgsOrDefault } from "./brand-arg";

const APPLY = process.argv.includes("--apply");
const MIN_SLIDES = 3;

async function main() {
  const { listPendingDrafts, updateDraftContent } =
    await import("../src/services/storage/draft-store.js");
  const { dropRepeatedSlides, repeatedSlidePairs } =
    await import("../src/services/llm/repetition-check.js");

  const brandId = await brandFromArgsOrDefault();
  let touched = 0;
  let removed = 0;
  for (const d of await listPendingDrafts(brandId)) {
    const pairs = repeatedSlidePairs(d.slides, d.shortTitle);
    if (pairs.length === 0) continue;
    const { slides, dropped } = dropRepeatedSlides(
      d.slides,
      MIN_SLIDES,
      d.shortTitle,
    );
    if (dropped === 0) continue;

    const kept = new Set(slides);
    const gone = d.slides
      .map((s, i) => ({ s, n: i + 2 }))
      .filter(({ s }) => !kept.has(s));
    console.log(`\n• ${d.shortTitle}`);
    console.log(
      `  ${d.slides.length + 1} → ${slides.length + 1} slides (com a capa)`,
    );
    for (const { s, n } of gone) {
      console.log(`  − slide ${n}: ${s.lead} — ${s.body.slice(0, 90)}…`);
    }
    touched++;
    removed += dropped;
    if (APPLY) {
      await updateDraftContent(d.id, { slides }, new Date());
      console.log("    gravado.");
    }
  }
  console.log(
    touched === 0
      ? "\nNenhum rascunho pendente com slides repetidos."
      : `\n${removed} slide(s) repetido(s) em ${touched} rascunho(s) ${APPLY ? "removido(s)" : "— rode com --apply para remover"}.`,
  );
}

main()
  .catch((err: unknown) => {
    console.error("Falha:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => process.exit(0));
