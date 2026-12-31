// Carrega .env antes de qualquer módulo da aplicação (deve ser o primeiro import).
//
//   npm run pipeline:run                    # todas as marcas em uso, em sequência
//   npm run pipeline:run -- --marca <id>    # só uma marca
import "dotenv/config";

import type { OrchestrationOutcome } from "../src/services/orchestration";
import { brandFromArgs } from "./brand-arg";

async function main() {
  // Import dinâmico garante que dotenv já executou quando os módulos avaliam
  // suas variáveis de ambiente no nível de módulo (ex.: src/lib/env.ts com Zod).
  const { runPipelineOnce, runPipelineForAllBrands } =
    await import("../src/services/orchestration/index.js");
  const { listBrands } = await import("../src/services/brands/brand-store.js");

  const only = await brandFromArgs();
  console.log("Iniciando esteira...");
  const runs = only
    ? [{ brandId: only, outcome: await runPipelineOnce(only) }]
    : await runPipelineForAllBrands("MANUAL");
  if (runs.length === 0) {
    console.log("Nenhuma marca com fontes ativas. Cadastre fontes em Fontes.");
    return;
  }

  const names = new Map((await listBrands()).map((b) => [b.id, b.name]));
  let failed = false;
  for (const { brandId, outcome } of runs) {
    console.log(`\n== ${names.get(brandId) ?? brandId} ==`);
    if (!outcome?.ok) {
      console.error(
        `Esteira falhou: ${outcome?.error ?? "a rodada não começou (veja o log)"}`,
      );
      failed = true;
    } else if (outcome.skipped) {
      console.log("Já há uma rodada em andamento — esta foi pulada.");
    } else {
      report(outcome);
    }
  }
  if (failed) process.exit(1);
}

function report(outcome: OrchestrationOutcome): void {
  const r = outcome.result;
  console.log("Esteira concluída:");
  console.log(`  Coletados:         ${r?.collected ?? 0}`);
  console.log(`  Após dedup:        ${r?.afterDedup ?? 0}`);
  console.log(`  Após filtro:       ${r?.afterFilter ?? 0}`);
  console.log(`  Novos (não proc.): ${r?.afterAlreadyProcessed ?? 0}`);
  console.log(`  Selecionados:      ${r?.selected ?? 0}`);
  console.log(`  Descartados (magro): ${r?.skippedThinContent ?? 0}`);
  console.log(`  Rascunhos criados: ${r?.draftsCreated ?? 0}`);
  console.log(
    `  Custo estimado:    US$ ${(r?.estimatedCostUsd ?? 0).toFixed(4)}`,
  );
  console.log(
    `  Duração:           ${(outcome.durationMs / 1000).toFixed(1)}s`,
  );

  if (r && r.errors.length > 0) {
    console.warn("\nErros durante a esteira:");
    for (const err of r.errors) {
      console.warn(`  - ${err}`);
    }
  }
}

main().catch((err: unknown) => {
  console.error("Esteira falhou:", err instanceof Error ? err.message : err);
  process.exit(1);
});
