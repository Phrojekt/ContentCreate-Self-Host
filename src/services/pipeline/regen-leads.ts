// Regeração dos rascunhos PENDENTES cujo lead (gancho) ficou fora do padrão:
// frase inteira (>8 palavras) ou rótulo de uma palavra. A nova geração passa
// pelo mesmo verificador da esteira (que agora penaliza leads assim), e o
// rascunho só é trocado se o resultado novo realmente estiver no padrão.
// Domínio com dependências injetadas: nada de banco, rede ou env aqui.

import { leadProblem } from "@/services/llm/quality-scorer";
import type { LlmOutput, LlmProvider } from "@/services/llm/llm-provider";
import type { NewsItem, SlideContent } from "@/types";

export interface LeadRegenTarget {
  draftId: string;
  title: string;
  /** Rascunhos editados por uma pessoa nunca são regerados. */
  edited: boolean;
  slides: SlideContent[];
  qualityScore: number | null;
  item: NewsItem;
}

export interface LeadRegenDeps {
  targets: () => Promise<LeadRegenTarget[]>;
  /** Lê o artigo integral (como a esteira faz) antes de gerar. */
  enrich: (item: NewsItem) => Promise<NewsItem>;
  llm: LlmProvider;
  /** Grava a nova geração; `false` se o rascunho mudou no meio do caminho. */
  replace: (draftId: string, output: LlmOutput) => Promise<boolean>;
  apply: boolean;
  emit?: (line: string) => void;
}

export interface LeadRegenSummary {
  inspected: number;
  needed: number;
  replaced: number;
  keptOld: number;
  failed: number;
}

/** Quantos leads do carrossel estão fora do padrão. */
export function badLeadCount(slides: SlideContent[]): number {
  return slides.filter((s) => leadProblem(s.lead ?? "") !== null).length;
}

export async function regenerateLongLeadDrafts(
  deps: LeadRegenDeps,
): Promise<LeadRegenSummary> {
  const emit = deps.emit ?? (() => undefined);
  const summary: LeadRegenSummary = {
    inspected: 0,
    needed: 0,
    replaced: 0,
    keptOld: 0,
    failed: 0,
  };

  for (const t of await deps.targets()) {
    summary.inspected++;
    if (t.edited) continue;
    const before = badLeadCount(t.slides);
    if (before === 0) continue;
    summary.needed++;
    if (!deps.apply) {
      emit(`[simulação] ${t.title} — ${before} lead(s) fora do padrão`);
      continue;
    }
    try {
      const enriched = await deps.enrich(t.item);
      const output = await deps.llm.summarize(enriched);
      const after = badLeadCount(output.slides ?? []);
      // Só troca se melhorou de verdade (menos leads ruins) — nunca piora um rascunho.
      if (after >= before || (output.slides ?? []).length === 0) {
        summary.keptOld++;
        emit(
          `[mantido] ${t.title} — nova geração ainda com ${after} lead(s) ruins (antes ${before})`,
        );
        continue;
      }
      if (await deps.replace(t.draftId, output)) {
        summary.replaced++;
        emit(
          `[regerado] ${t.title} — leads ruins ${before} → ${after}, nota ${t.qualityScore ?? "?"} → ${Math.round(output.quality?.total ?? 0)}`,
        );
      } else {
        summary.keptOld++;
        emit(`[mantido] ${t.title} — o rascunho mudou durante a geração`);
      }
    } catch (err) {
      summary.failed++;
      emit(
        `[falhou] ${t.title} — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return summary;
}
