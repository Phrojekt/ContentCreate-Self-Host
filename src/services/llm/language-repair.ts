// Reparo de idioma (R0 — DEC-031). Quando o verificador acha inglês num
// rascunho (título copiado da manchete da fonte, citação sem traduzir…), em
// vez de gastar uma geração inteira (que ainda pode errar de novo), pede ao
// MESMO modelo só a tradução dos campos afetados. Barato (poucos campos),
// determinístico no que valida (só aceita o que deixou de ser inglês) e
// fail-safe: qualquer falha devolve o texto original.

import { logger } from "@/lib/logger";
import { englishLeak, type LeakKind } from "./language-check";
import type { LlmOutput } from "./llm-provider";
import { applyTextFields, collectTextFields } from "./output-text";

/** Quem sabe responder um prompt livre com JSON (Ollama/Anthropic já implementam). */
export interface JsonCompleterLike {
  completeJson(prompt: string): Promise<string>;
}

export function canComplete(x: unknown): x is JsonCompleterLike {
  return (
    typeof x === "object" &&
    x !== null &&
    typeof (x as JsonCompleterLike).completeJson === "function"
  );
}

/** Tipo de avaliação por campo (citação e títulos curtos são mais rígidos). */
function kindOf(key: string): LeakKind {
  if (key.endsWith(".quote.text")) return "quote";
  if (key === "title" || key.endsWith(".lead") || key.endsWith(".eyebrow")) {
    return "short";
  }
  return "text";
}

/** Campos que ainda vazam inglês (chave → texto). */
export function leakyFields(output: LlmOutput): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(collectTextFields(output))) {
    if (englishLeak(v, kindOf(k)).leaked) out[k] = v;
  }
  return out;
}

export function buildRepairPrompt(fields: Record<string, string>): string {
  return `Você é tradutor e revisor editorial de português do Brasil.

TAREFA: cada valor do JSON abaixo é um trecho de um post de Instagram que ainda tem palavras ou frases em INGLÊS. Reescreva cada trecho em português do Brasil.

REGRAS:
1. Traduza TODO o inglês: verbos, substantivos e frases inteiras (ex.: um verbo de manchete como "sues" vira "processa"; "lawsuit" vira "ação judicial").
2. Se o trecho for uma FALA/citação, traduza a fala inteira de forma fiel e natural. Não deixe nenhuma palavra em inglês.
3. Mantenha como estão: nomes de pessoas, empresas, produtos e siglas (OpenAI, Apple, GPT, API, LLM, NVIDIA…). Nomes de lugares ganham a grafia portuguesa (California → Califórnia).
4. NÃO acrescente informação, número ou nome novo e NÃO mude o sentido. Mantenha aproximadamente o mesmo tamanho.
5. Trechos que já estão em português: devolva IGUAIS.
6. Português do Brasil, tom sóbrio, sem hype.
7. Escreva como um falante nativo: confira a concordância de gênero e número ("uma armadilha", não "um armadilha"), use a ordem natural das palavras ("jovens talentosos", não "inteligentes jovens") e prefira a expressão idiomática à tradução palavra por palavra.

Responda SOMENTE com um objeto JSON com EXATAMENTE as mesmas chaves, cada uma com o texto em português:

${JSON.stringify(fields, null, 2)}`;
}

function parseObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(text.slice(start, end + 1)) as unknown;
    return v && typeof v === "object" && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface RepairResult {
  output: LlmOutput;
  /** Chaves traduzidas com sucesso. */
  repaired: string[];
  /** Chaves que continuaram em inglês (o verificador vai reprovar de novo). */
  failed: string[];
}

/**
 * Traduz os campos em inglês de um `LlmOutput`. Só aceita a tradução de um
 * campo quando ela (a) é texto não vazio, (b) tem tamanho plausível
 * (0,4×–2,5× o original) e (c) já não vaza inglês. Nunca lança.
 */
export async function repairLanguage(
  output: LlmOutput,
  completer: JsonCompleterLike,
): Promise<RepairResult> {
  const leaky = leakyFields(output);
  const keys = Object.keys(leaky);
  if (keys.length === 0) return { output, repaired: [], failed: [] };

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = parseObject(
      await completer.completeJson(buildRepairPrompt(leaky)),
    );
  } catch (err) {
    logger.warn({ err }, "Reparo de idioma: chamada ao modelo falhou");
  }
  if (!parsed) return { output, repaired: [], failed: keys };

  const accepted: Record<string, string> = {};
  const failed: string[] = [];
  for (const k of keys) {
    const candidate = parsed[k];
    const original = leaky[k]!;
    const ok =
      typeof candidate === "string" &&
      candidate.trim().length > 0 &&
      candidate.length >= original.length * 0.4 &&
      candidate.length <= original.length * 2.5 &&
      !englishLeak(candidate, kindOf(k)).leaked;
    if (ok) accepted[k] = (candidate as string).trim();
    else failed.push(k);
  }

  return {
    output: applyTextFields(output, accepted),
    repaired: Object.keys(accepted),
    failed,
  };
}

/** Nome legível de um campo ("s3.body" → "slide 5") para avisos ao humano. */
export function describeField(key: string): string {
  if (key === "title") return "o título";
  if (key === "caption") return "a legenda";
  const m = /^s(\d+)\.(.+)$/.exec(key);
  if (!m) return key;
  const slide = Number(m[1]) + 2; // slide 1 é a capa; o corpo começa no 2
  return m[2]!.startsWith("quote")
    ? `a citação do slide ${slide}`
    : `o slide ${slide}`;
}

/** Avisos legíveis para o editor: onde ainda há inglês (vazio = tudo em português). */
export function languageWarnings(output: LlmOutput): string[] {
  const keys = Object.keys(leakyFields(output));
  if (keys.length === 0) return [];
  const where = [...new Set(keys.map(describeField))];
  return [`Ainda há inglês em ${where.join(", ")} — traduza para o português.`];
}
