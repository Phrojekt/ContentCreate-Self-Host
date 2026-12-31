// Escritor de conceitos visuais (DEC-042): o LLM local (Ollama) descreve o
// ASSUNTO da notícia como metáfora visual, sem nomes. Fail-safe: erro → conceito
// genérico do nicho, nunca bloqueia a esteira.

import { logger } from "@/lib/logger";
import type { NewsItem } from "@/types";
import {
  buildConceptPrompt,
  DEFAULT_CONCEPT,
  parseConcepts,
} from "./image-prompt";

export type ConceptWriter = (
  item: NewsItem,
  count: number,
) => Promise<string[]>;

export function ollamaConceptWriter(options: {
  model: string;
  /** Conceito de reserva da marca (DEC-048). */
  reserve?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): ConceptWriter {
  const base = (options.baseUrl ?? "http://localhost:11434").replace(/\/$/, "");
  const fetchFn = options.fetchFn ?? fetch;
  return async (item, count) => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? 60_000,
    );
    try {
      const res = await fetchFn(`${base}/api/generate`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: options.model,
          prompt: buildConceptPrompt(item, count),
          stream: false,
          options: { temperature: 0.7 },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { response?: string };
      const concepts = parseConcepts(body.response ?? "", count);
      if (concepts.length > 0) return concepts;
      throw new Error("resposta sem conceitos utilizáveis");
    } catch (err) {
      logger.debug(
        { err: err instanceof Error ? err.message : String(err) },
        "Conceito visual: LLM indisponível — usando o genérico",
      );
      return [options.reserve ?? DEFAULT_CONCEPT];
    } finally {
      clearTimeout(timer);
    }
  };
}
