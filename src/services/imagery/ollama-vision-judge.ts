// Juiz visual local (DEC-034): um modelo multimodal do Ollama olha a imagem e
// diz se ela serve de capa para ESTA notícia. Opcional — só liga com
// OLLAMA_VISION_MODEL (ex.: "qwen2.5vl:7b", "llava:7b"). Fail-safe: qualquer
// erro devolve `null` e vale a heurística.

import { logger } from "@/lib/logger";
import type { ImageJudge } from "./image-selector";

export interface OllamaVisionJudgeOptions {
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  /**
   * "news" (padrão): foto da matéria, tem de MOSTRAR o assunto.
   * "stock": foto de banco (DEC-043), basta ILUSTRAR o tema com sobriedade.
   */
  mode?: "news" | "stock";
}

/** Prompt do juiz — critérios editoriais e de privacidade, resposta em JSON. */
export function buildJudgePrompt(title: string, summary: string): string {
  return `Você é editor de fotografia de um perfil de notícias no Instagram.
Decida se a imagem anexada serve como foto de capa do post abaixo.

Manchete: ${title}
Resumo: ${summary.slice(0, 400)}

REPROVE se a imagem for:
- só um logotipo, ícone, marca d'água ou arte genérica do portal;
- captura de tela ou infográfico cheio de texto (ilegível no celular);
- foto de banco de imagem sem relação com o assunto da manchete;
- conteúdo violento, sexual, chocante ou que exponha uma criança;
- foto de pessoa comum identificável que não é parte da notícia.

APROVE se mostrar o assunto, o produto, a empresa, o lugar ou a pessoa pública da notícia,
ou uma ilustração editorial claramente ligada ao tema.

Responda SÓ com JSON: {"adequada": true|false, "motivo": "<até 12 palavras, em português>"}`;
}

/**
 * Prompt do juiz para foto de BANCO DE IMAGEM (DEC-043): foto ilustrativa é o
 * esperado; reprova o que pareceria propaganda, render ou texto/logo de marca.
 */
export function buildStockJudgePrompt(title: string, summary: string): string {
  return `Você é editor de fotografia de um perfil de notícias de tecnologia no Instagram.
A imagem anexada vem de um banco de imagens gratuito e vai ILUSTRAR o post abaixo, como um jornal faz com foto de arquivo.

Manchete: ${title}
Resumo: ${summary.slice(0, 400)}

APROVE se for uma FOTOGRAFIA real, nítida e profissional cujo tema combine com o assunto
(o setor, a atividade, o tipo de objeto ou de ambiente: chips, computadores, celulares,
escritórios, pessoas trabalhando com tecnologia, data centers etc.).

REPROVE se:
- for render 3D, arte digital, ilustração ou montagem (não é foto);
- tiver logotipo, marca ou texto legível em destaque;
- o tema não tiver nada a ver com o assunto (ex.: comida, paisagem, animal numa notícia de chips);
- for borrada, escura demais, cheia de filtro ou com cara de anúncio;
- tiver conteúdo violento, sexual ou criança em destaque.

Responda SÓ com JSON: {"adequada": true|false, "motivo": "<até 12 palavras, em português>"}`;
}

/** Modelo multimodal usado quando OLLAMA_VISION_MODEL não é definido (DEC-041). */
export const DEFAULT_VISION_MODEL = "qwen2.5vl:7b";

/**
 * Modelo do juiz a partir do env: vazio/ausente → padrão; "off", "none",
 * "false" ou "0" → desligado (`null`).
 */
export function resolveVisionModel(value: string | undefined): string | null {
  const v = value?.trim();
  if (!v) return DEFAULT_VISION_MODEL;
  return /^(off|none|false|0|desligado)$/i.test(v) ? null : v;
}

/** Falhas seguidas (Ollama fora do ar/sem o modelo) até desistir da rodada. */
const MAX_CONSECUTIVE_FAILURES = 2;

export class OllamaVisionJudge implements ImageJudge {
  readonly id: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private failures = 0;

  constructor(private readonly options: OllamaVisionJudgeOptions) {
    this.id = `ollama-vision:${options.model}${options.mode === "stock" ? ":stock" : ""}`;
    this.baseUrl = (options.baseUrl ?? "http://localhost:11434").replace(
      /\/$/,
      "",
    );
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async judge(input: {
    data: Buffer;
    title: string;
    summary: string;
  }): Promise<{ suitable: boolean; reason: string } | null> {
    // Disjuntor: Ollama indisponível não pode custar um timeout por imagem.
    if (this.failures >= MAX_CONSECUTIVE_FAILURES) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/generate`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.options.model,
          prompt: (this.options.mode === "stock"
            ? buildStockJudgePrompt
            : buildJudgePrompt)(input.title, input.summary),
          images: [input.data.toString("base64")],
          stream: false,
          format: "json",
          options: { temperature: 0 },
        }),
      });
      if (!res.ok) {
        this.failures++;
        return null;
      }
      this.failures = 0;
      const body = (await res.json()) as { response?: string };
      return parseJudgeVerdict(body.response ?? "");
    } catch (err) {
      this.failures++;
      logger.debug(
        { err: err instanceof Error ? err.message : String(err) },
        "Juiz visual indisponível — vale a heurística",
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Lê o JSON do juiz; formato inesperado → `null` (não reprova por engano). */
export function parseJudgeVerdict(
  text: string,
): { suitable: boolean; reason: string } | null {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const suitable = obj["adequada"] ?? obj["suitable"];
    if (typeof suitable !== "boolean") return null;
    const reason = obj["motivo"] ?? obj["reason"];
    return {
      suitable,
      reason: typeof reason === "string" && reason.trim() ? reason.trim() : "",
    };
  } catch {
    return null;
  }
}

/** Inspeção das imagens GERADAS (DEC-042): barra texto, bandeiras, logos e gente. */
export function buildInspectPrompt(): string {
  return `Inspect this illustration before it is published.
Answer "problema": true if it contains ANY of: readable or pseudo text, letters, numbers, question marks or other typographic symbols; flags; logos or brand marks; human faces, hands or people; real-world landmarks.
Abstract shapes, circuits, gears, chips, locks and light effects are fine.
Respond ONLY with JSON: {"problema": true|false, "motivo": "<up to 10 words, English>"}`;
}

export interface ImageInspector {
  /** `null` = não deu para inspecionar (aceita a imagem; fail-open só aqui). */
  inspect(jpeg: Buffer): Promise<{ problem: boolean; reason: string } | null>;
}

export function parseInspection(
  text: string,
): { problem: boolean; reason: string } | null {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const problem = obj["problema"] ?? obj["problem"];
    if (typeof problem !== "boolean") return null;
    const reason = obj["motivo"] ?? obj["reason"];
    return { problem, reason: typeof reason === "string" ? reason.trim() : "" };
  } catch {
    return null;
  }
}

export function ollamaImageInspector(options: {
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): ImageInspector {
  const base = (options.baseUrl ?? "http://localhost:11434").replace(/\/$/, "");
  const fetchFn = options.fetchFn ?? fetch;
  let failures = 0;
  return {
    async inspect(jpeg) {
      if (failures >= MAX_CONSECUTIVE_FAILURES) return null;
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
            prompt: buildInspectPrompt(),
            images: [jpeg.toString("base64")],
            stream: false,
            format: "json",
            options: { temperature: 0 },
          }),
        });
        if (!res.ok) {
          failures++;
          return null;
        }
        failures = 0;
        const body = (await res.json()) as { response?: string };
        return parseInspection(body.response ?? "");
      } catch {
        failures++;
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
