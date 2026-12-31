// Traduz o inglês que vazou em rascunhos PENDENTES já gerados (R0 — DEC-031):
// título copiado da manchete da fonte, citação sem traduzir etc. Usa o mesmo
// modelo da esteira, só nos campos afetados, e reavalia a nota.
//
//   npx tsx scripts/fix-language.ts            # só mostra o que mudaria
//   npx tsx scripts/fix-language.ts --apply    # grava no banco
//   ... --marca <id>                            # outra marca (padrão: a de fábrica)
//
// Não aprova nem publica nada (DEC-011); rascunhos já aprovados não são tocados.

import "dotenv/config";

import { brandFromArgsOrDefault } from "./brand-arg";

const APPLY = process.argv.includes("--apply");

async function main() {
  const {
    listPendingDrafts,
    getDraftDetail,
    updateDraftContent,
    updateDraftQuality,
  } = await import("../src/services/storage/draft-store.js");
  const { leakyFields, repairLanguage } =
    await import("../src/services/llm/language-repair.js");
  const { collectTextFields, mapTextFields } =
    await import("../src/services/llm/output-text.js");
  const { fixKnownEnglishTerms } =
    await import("../src/services/llm/language-check.js");
  const { scoreOutput } = await import("../src/services/llm/quality-scorer.js");
  const { computeContentTarget } =
    await import("../src/services/llm/content-target.js");
  const { buildSlideCompleter } =
    await import("../src/services/orchestration/index.js");
  const { getEffectiveSettings } =
    await import("../src/services/settings/settings-store.js");
  const { brandProfileOf } = await import("../src/lib/settings-schema.js");

  const brandId = await brandFromArgsOrDefault();
  const settings = await getEffectiveSettings(brandId);
  const profile = brandProfileOf(settings);
  const completer = buildSlideCompleter(profile);

  const drafts = await listPendingDrafts(brandId);
  let touched = 0;

  for (const d of drafts) {
    let output = {
      shortTitle: d.shortTitle,
      caption: d.caption,
      hashtags: d.hashtags,
      slides: d.slides,
    };

    // 1) Correções sem modelo: "AI" → "IA", "California" → "Califórnia".
    const deterministic = mapTextFields(output, fixKnownEnglishTerms);
    const changedKeys = Object.entries(collectTextFields(output))
      .filter(([k, v]) => collectTextFields(deterministic)[k] !== v)
      .map(([k]) => k);
    if (changedKeys.length > 0) {
      console.log(`
• ${d.id} — ${d.shortTitle}`);
      console.log(`  sigla/grafia corrigida em: ${changedKeys.join(", ")}`);
      output = {
        ...deterministic,
        hashtags: d.hashtags,
        slides: deterministic.slides ?? [],
      };
      touched++;
      if (APPLY) {
        await updateDraftContent(
          d.id,
          {
            shortTitle: output.shortTitle,
            caption: output.caption,
            slides: output.slides ?? [],
          },
          new Date(),
        );
        console.log("    gravado.");
      }
    }

    // 2) Inglês de verdade: o modelo traduz só os campos afetados.
    const keys = Object.keys(leakyFields(output));
    if (keys.length === 0) continue;

    console.log(`\n• ${d.id} — ${d.shortTitle}`);
    console.log(`  inglês em: ${keys.join(", ")}`);

    const fixed = await repairLanguage(output, completer);
    if (fixed.repaired.length === 0) {
      console.log(
        "  ✗ o modelo não conseguiu traduzir — edite à mão no editor.",
      );
      continue;
    }
    touched++;
    console.log(`  ✓ traduzido: ${fixed.repaired.join(", ")}`);
    if (fixed.failed.length)
      console.log(`  ! seguem em inglês: ${fixed.failed.join(", ")}`);
    const after = collectTextFields(fixed.output);
    for (const k of fixed.repaired) {
      console.log(`    ${k}: ${after[k]}`);
    }

    const detail = await getDraftDetail(d.id);
    const source = detail?.summary ?? "";
    const score = scoreOutput(
      fixed.output,
      computeContentTarget(source.length),
      profile.handle,
      source || undefined,
    );
    console.log(`    nota: ${score.total}/100`);

    if (APPLY) {
      await updateDraftContent(
        d.id,
        {
          shortTitle: fixed.output.shortTitle,
          caption: fixed.output.caption,
          slides: fixed.output.slides ?? [],
        },
        new Date(),
      );
      await updateDraftQuality(d.id, {
        total: score.total,
        breakdown: { ...score.breakdown },
        violations: score.violations,
        attempts: 1,
      });
      console.log("    gravado.");
    }
  }

  console.log(
    touched === 0
      ? "\nNenhum rascunho pendente com inglês para corrigir."
      : `\n${touched} rascunho(s) ${APPLY ? "corrigido(s)" : "corrigível(is) — rode com --apply para gravar"}.`,
  );
}

main()
  .catch((err: unknown) => {
    console.error("Falha:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => process.exit(0));
