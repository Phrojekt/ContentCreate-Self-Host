// Refaz SÓ o último slide dos rascunhos PENDENTES cujo fechamento não segue a
// DEC-046 (resumo em vez de consequência + pergunta + CTA, sem "Siga", rótulo
// "RESUMO"). Usa o mesmo reparo curto da esteira (`repairClosing`).
//
//   npx tsx scripts/regen-closings.ts           # simula e mostra antes/depois
//   npx tsx scripts/regen-closings.ts --apply   # grava
//   ... --include-edited                        # inclui os editados por pessoa
//   ... --marca <id>                            # outra marca (padrão: a de fábrica)
//
// Não toca os outros slides, a legenda, a imagem nem o status. Rascunhos
// editados por uma pessoa ficam de fora (salvo --include-edited). Só grava quando o fechamento novo
// pontua mais que o antigo. O relatório de verificação é atualizado só na
// parte do último slide.

import "dotenv/config";

import { brandFromArgsOrDefault } from "./brand-arg";

async function main() {
  const apply = process.argv.includes("--apply");
  const includeEdited = process.argv.includes("--include-edited");
  const { prisma } = await import("../src/lib/prisma.js");
  const { buildSlideCompleter } =
    await import("../src/services/orchestration/index.js");
  const { getEffectiveSettings } =
    await import("../src/services/settings/settings-store.js");
  const { brandProfileOf } = await import("../src/lib/settings-schema.js");
  const { parseSlideContentArray } =
    await import("../src/lib/slide-content.js");
  const { checkClosing, finalizeClosing } =
    await import("../src/services/llm/closing.js");
  const { repairClosing } =
    await import("../src/services/llm/closing-repair.js");
  const { computeContentTarget } =
    await import("../src/services/llm/content-target.js");

  const brandId = await brandFromArgsOrDefault();
  const settings = await getEffectiveSettings(brandId);
  const profile = brandProfileOf(settings);
  const completer = buildSlideCompleter(profile);
  const brand = { handle: profile.handle, niche: profile.niche };

  const rows = await prisma.draft.findMany({
    where: { brandId, status: "PENDING" },
    include: { newsItem: true },
    orderBy: { createdAt: "desc" },
  });

  let needed = 0;
  let replaced = 0;
  let kept = 0;
  let skippedEdited = 0;
  for (const r of rows) {
    const slides = parseSlideContentArray(JSON.parse(r.slides) as unknown);
    const before = checkClosing(slides, r.shortTitle, brand.handle);
    const old = slides.at(-1);
    const ok =
      old?.slideType === "closing" &&
      before.points === 15 &&
      before.violations.length === 0 &&
      (old.body ?? "").includes(brand.handle);
    if (ok) continue;
    if (r.editedAt && !includeEdited) {
      skippedEdited++;
      console.log(`\n· pulado (editado por pessoa): ${r.shortTitle}`);
      continue;
    }
    needed++;

    const maxSlides = Math.max(
      slides.length,
      computeContentTarget(r.newsItem.summary.length).slideCount,
    );
    const fixed = await repairClosing(
      { shortTitle: r.shortTitle, caption: r.caption, hashtags: [], slides },
      completer,
      brand,
      maxSlides,
    );
    const next = fixed.repaired
      ? (fixed.output.slides ?? slides)
      : finalizeClosing(slides, brand);
    const after = checkClosing(next, r.shortTitle, brand.handle);
    const last = next.at(-1);

    console.log(
      `\n## ${r.shortTitle}  (${before.points}/15 → ${after.points}/15)`,
    );
    console.log(
      `ANTES  [${old?.eyebrow ?? ""}] ${old?.lead ?? ""}\n       ${old?.body ?? ""}`,
    );
    console.log(
      `DEPOIS [${last?.eyebrow ?? ""}] ${last?.lead ?? ""}\n       ${last?.body ?? ""}`,
    );
    if (after.violations.length)
      console.log(`  avisos: ${after.violations.join(" | ")}`);

    if (after.points < before.points || JSON.stringify(next) === r.slides) {
      kept++;
      continue;
    }
    replaced++;
    if (!apply) continue;

    // Relatório: troca só o que é do último slide.
    let report: string | null = r.qualityReport;
    try {
      const rep = r.qualityReport
        ? (JSON.parse(r.qualityReport) as {
            breakdown?: Record<string, number>;
            violations?: string[];
          })
        : null;
      if (rep) {
        rep.violations = [
          ...(rep.violations ?? []).filter(
            (v) => !v.startsWith("Último slide"),
          ),
          ...after.violations,
        ];
        if (rep.breakdown) rep.breakdown["lastSlide"] = 5 + after.points;
        report = JSON.stringify(rep);
      }
    } catch {
      // relatório corrompido: deixa como está
    }
    await prisma.draft.update({
      where: { id: r.id },
      data: { slides: JSON.stringify(next), qualityReport: report },
    });
  }

  console.log(
    `\n${apply ? "Concluído" : "Simulação"}: ${rows.length} pendentes, ${needed} com fechamento fora do padrão, ` +
      `${replaced} ${apply ? "refeitos" : "seriam refeitos"}, ${kept} mantidos, ${skippedEdited} editados pulados.`,
  );
  await prisma.$disconnect();
}

main().catch((err: unknown) => {
  console.error("Falhou:", err instanceof Error ? err.message : err);
  process.exit(1);
});
