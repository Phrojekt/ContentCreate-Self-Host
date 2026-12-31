import { AGENTIC_MAX_ATTEMPTS, QUALITY_MIN_SCORE } from "@/constants/quality";
import { finalizeClosing } from "./closing";
import { repairClosing } from "./closing-repair";
import { projectConfig } from "@config/project.config";
import { logger } from "@/lib/logger";
import type { EmbeddingProvider } from "@/services/embedding";
import type { RecalledMemory } from "@/services/memory";
import { selectVariant } from "@/services/rendering/theme-selector";
import { classifyCategory, type CategoriesConfig } from "@/lib/categories";
import type { NewsItem } from "@/types";
import { stripUnsupportedAttributions } from "./attribution-check";
import { computeContentTarget } from "./content-target";
import type { LlmOutput, LlmProvider } from "./llm-provider";
import { canComplete, repairLanguage } from "./language-repair";
import { dropRepeatedSlides } from "./repetition-check";
import { scoreOutput, type ScoreResult } from "./quality-scorer";

export type RecallMemory = (
  embedder: EmbeddingProvider,
  queryText: string,
  opts: { kind: "PROCEDURAL" | "EPISODIC"; category?: string; topK: number },
) => Promise<RecalledMemory[]>;

export interface AgenticRagDeps {
  /** Provider de embeddings p/ recall de memória. Ausente → segue sem memória (fail-safe). */
  embedder?: EmbeddingProvider;
  /** Busca na memória da marca, já ligada a ela (DEC-048). Ausente → sem memória. */
  recallMemory?: RecallMemory;
  /** Regras "sempre usar" (DEC-047) — não dependem do embedder. */
  recallPinned?: (category?: string) => Promise<RecalledMemory[]>;
  /** Tentativas máximas por artigo (default: 3). */
  maxAttempts?: number;
  /** Pontuação mínima para aprovação (default: 90). */
  minScore?: number;
  /** Quantas entradas de memória recuperar na 1ª tentativa (default: 4; dobra a partir da 2ª). */
  memoryTopK?: number;
  /** @ exigido no CTA final pelo verificador (DEC-027). Default: config/. */
  handle?: string;
  /** Nicho da marca — vai na linha fixa "Siga …" do fechamento (DEC-046). */
  niche?: string;
  /** Categorias configuradas (DEC-028) — recall episódico por categoria. */
  categories?: CategoriesConfig;
}

/** Um passo do loop — a "memória de curto prazo" da geração (DEC-017): existe só durante `summarize()`, nunca persistida. */
export interface AttemptTrace {
  attempt: number;
  score: number;
  passed: boolean;
  violations: string[];
  guidanceUsed: string[];
}

type Best = { output: LlmOutput; score: ScoreResult };

/**
 * Loop Agentic RAG (DEC-017): interpreta a notícia, seleciona contexto
 * (memória procedural/episódica recuperada por similaridade — DEC-020; as
 * fontes correlatas de cross-checagem já vêm anexadas pelo Bloco 2 — DEC-019),
 * gera, verifica (`scoreOutput`) e, se a relevância ainda for baixa,
 * reinterpreta — amplia o recall de memória e injeta o feedback corretivo da
 * tentativa anterior — antes de regenerar.
 *
 * Substitui `QualityGatedProvider` na composição default (mesma degradação
 * graciosa: nunca lança, devolve o melhor resultado obtido ao esgotar as
 * tentativas). Sem `embedder` configurado, funciona só com o feedback
 * corretivo entre tentativas (fail-safe — memória é sempre opcional).
 */
/** Anexa a nota do verificador ao resultado devolvido (UI-21). */
function withQuality(
  output: LlmOutput,
  score: ScoreResult,
  attempts: number,
): LlmOutput {
  return {
    ...output,
    quality: {
      total: score.total,
      breakdown: { ...score.breakdown },
      violations: [...score.violations],
      attempts,
    },
  };
}

export class AgenticRagProvider implements LlmProvider {
  readonly id: string;
  private readonly embedder: EmbeddingProvider | undefined;
  private readonly recallMemory: AgenticRagDeps["recallMemory"];
  private readonly recallPinned: AgenticRagDeps["recallPinned"];
  private readonly maxAttempts: number;
  private readonly minScore: number;
  private readonly memoryTopK: number;
  private readonly handle: string;
  private readonly niche: string;
  private readonly categories: CategoriesConfig | undefined;

  constructor(
    private readonly inner: LlmProvider,
    deps: AgenticRagDeps = {},
  ) {
    this.id = `agentic-rag(${inner.id})`;
    this.embedder = deps.embedder;
    this.recallMemory = deps.recallMemory;
    this.recallPinned = deps.recallPinned;
    this.maxAttempts = deps.maxAttempts ?? AGENTIC_MAX_ATTEMPTS;
    this.minScore = deps.minScore ?? QUALITY_MIN_SCORE;
    this.memoryTopK = deps.memoryTopK ?? 4;
    this.handle = deps.handle ?? projectConfig.social.instagramHandle;
    this.niche = deps.niche ?? projectConfig.theme.name;
    this.categories = deps.categories;
  }

  async summarize(item: NewsItem): Promise<LlmOutput> {
    const sourceText = item.content ?? item.summary;
    const readText = [
      item.title,
      sourceText,
      ...(item.corroboratingSources ?? []).map((s) => JSON.stringify(s)),
    ].join("\n");
    const target = computeContentTarget(sourceText.length);
    const handle = this.handle;
    // Referência temporal (DEC-032): hoje e a data da notícia — anos fora disso
    // e fora do texto-fonte são reprovados pelo verificador.
    const yearContext = { today: new Date(), publishedAt: item.publishedAt };
    const queryText = `${item.title}\n${sourceText.slice(0, 500)}`;

    const trace: AttemptTrace[] = [];
    let best: Best | null = null;
    // Categoria só é conhecida DEPOIS de uma 1ª geração (deriva de shortTitle+caption) —
    // por isso a memória episódica (few-shot por categoria) só entra a partir da 2ª tentativa.
    let category: string | undefined;

    // Regras fixas do dono: uma leitura por notícia. Aqui a categoria vem da
    // própria matéria, para uma regra de categoria já valer na 1ª tentativa.
    const pinned = this.recallPinned
      ? (
          await this.recallPinned(this.categoryOf(item.title, item.summary))
        ).map((m) => m.content)
      : [];

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      const guidance = [
        ...pinned,
        ...(await this.selectGuidance(queryText, category, attempt, best)),
      ];

      const enrichedItem: NewsItem = guidance.length
        ? { ...item, learnedGuidance: guidance }
        : item;
      let output = await this.inner.summarize(enrichedItem);
      // Slides que repetem a mesma informação saem antes de avaliar (DEC-033):
      // o leitor nunca vê duas páginas iguais, mesmo que o modelo insista.
      const tidy = dropRepeatedSlides(
        output.slides ?? [],
        target.minSlideCount,
        output.shortTitle,
      );
      if (tidy.dropped > 0) {
        logger.info(
          { dropped: tidy.dropped, before: output.slides?.length ?? 0 },
          "Agentic RAG: slides repetidos removidos",
        );
        output = { ...output, slides: tidy.slides };
      }
      // Fechamento (DEC-046): rótulo sem "RESUMO" e a linha "Siga" exata da
      // marca — texto fixo, não depende do modelo lembrar.
      output = {
        ...output,
        slides: finalizeClosing(output.slides ?? [], {
          handle,
          niche: this.niche,
        }),
      };
      // O 7B esquece o fim do carrossel: se o fechamento não passa, uma
      // chamada curta escreve só as peças dele e o sistema monta o slide.
      if (canComplete(this.inner)) {
        const fixed = await repairClosing(
          output,
          this.inner,
          { handle, niche: this.niche },
          target.slideCount,
        );
        if (fixed.repaired) {
          logger.info(
            { points: fixed.check.points, violations: fixed.check.violations },
            "Agentic RAG: fechamento refeito pelo reparo",
          );
          output = fixed.output;
        }
      }
      let score = scoreOutput(
        output,
        target,
        handle,
        sourceText,
        yearContext,
        readText,
      );

      // R0 (DEC-031): inglês vazando → traduz só os campos afetados com o
      // mesmo modelo, em vez de gastar uma geração inteira (que repete o erro
      // com frequência). Reavalia depois; falha do reparo é inofensiva.
      if (score.breakdown.language === 0 && canComplete(this.inner)) {
        const fixed = await repairLanguage(output, this.inner);
        if (fixed.repaired.length > 0) {
          logger.info(
            { repaired: fixed.repaired, failed: fixed.failed },
            "Agentic RAG: inglês traduzido pelo reparo de idioma",
          );
          output = fixed.output;
          score = scoreOutput(
            output,
            target,
            handle,
            sourceText,
            yearContext,
            readText,
          );
        }
      }

      trace.push({
        attempt,
        score: score.total,
        passed: score.passed,
        violations: score.violations,
        guidanceUsed: guidance,
      });
      logger.info(
        {
          provider: this.inner.id,
          attempt,
          maxAttempts: this.maxAttempts,
          score: score.total,
          passed: score.passed,
          memoryEntries: guidance.length,
          ...(score.violations.length > 0 && { violations: score.violations }),
        },
        `Agentic RAG: tentativa ${attempt}/${this.maxAttempts} — ${score.total}/100${score.passed ? " ✓" : " ✗"}`,
      );

      if (!best || score.total > best.score.total) best = { output, score };
      category = this.categoryOf(output.shortTitle, output.caption);

      if (score.passed) return withQuality(output, score, attempt);

      if (attempt < this.maxAttempts) {
        logger.warn(
          { score: score.total, violations: score.violations },
          `Agentic RAG: reinterpretando e regenerando (${score.total} < ${this.minScore})`,
        );
      }
    }

    logger.error(
      {
        bestScore: best!.score.total,
        violations: best!.score.violations,
        maxAttempts: this.maxAttempts,
        trace,
      },
      `Agentic RAG: esgotadas ${this.maxAttempts} tentativas — usando melhor resultado (${best!.score.total}/100)`,
    );
    // Fala inventada não vai para a fila, mesmo na melhor tentativa: sai o
    // trecho e a nota é refeita sobre o que sobrou.
    const output = stripUnsupportedAttributions(best!.output, readText);
    const score = scoreOutput(
      output,
      target,
      handle,
      sourceText,
      yearContext,
      readText,
    );
    return withQuality(output, score, this.maxAttempts);
  }

  private categoryOf(title: string, text: string): string {
    return this.categories
      ? classifyCategory(title, text, this.categories)
      : selectVariant(title, text);
  }

  /**
   * Interpretar/selecionar (Source Selector — DEC-020): memória procedural
   * genérica sempre que houver embedder; a partir da 2ª tentativa, amplia o
   * recall e soma memória episódica (few-shot) da categoria observada na
   * tentativa anterior, mais o feedback corretivo dos `violations`.
   */
  private async selectGuidance(
    queryText: string,
    category: string | undefined,
    attempt: number,
    best: Best | null,
  ): Promise<string[]> {
    if (!this.embedder || !this.recallMemory) {
      return this.correctiveFeedback(best);
    }

    const topK = attempt === 1 ? this.memoryTopK : this.memoryTopK * 2;
    try {
      const [procedural, episodic] = await Promise.all([
        this.recallMemory(this.embedder, queryText, {
          kind: "PROCEDURAL",
          ...(category ? { category } : {}),
          topK,
        }),
        attempt > 1 && category
          ? this.recallMemory(this.embedder, queryText, {
              kind: "EPISODIC",
              category,
              topK: 2,
            })
          : Promise.resolve<RecalledMemory[]>([]),
      ]);

      return [
        ...procedural.map((m) => m.content),
        ...episodic.map((m) => `Exemplo do que funcionou antes: ${m.content}`),
        ...this.correctiveFeedback(best),
      ];
    } catch (err) {
      logger.warn(
        { err },
        "Agentic RAG: recall de memória falhou — seguindo só com feedback corretivo (fail-safe)",
      );
      return this.correctiveFeedback(best);
    }
  }

  /** Transforma os `violations` da melhor tentativa até agora em instrução corretiva explícita. */
  private correctiveFeedback(best: Best | null): string[] {
    if (!best || best.score.violations.length === 0) return [];
    return [
      `A tentativa anterior foi reprovada por: ${best.score.violations.join("; ")}. Corrija especificamente isso nesta nova tentativa.`,
    ];
  }
}
