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

export class OllamaVisionJudge implements ImageJudge {
  readonly id: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly options: OllamaVisionJudgeOptions) {
    this.id = `ollama-vision:${options.model}`;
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`${this.baseUrl}/api/generate`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.options.model,
          prompt: buildJudgePrompt(input.title, input.summary),
          images: [input.data.toString("base64")],
          stream: false,
          format: "json",
          options: { temperature: 0 },
        }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { response?: string };
      return parseJudgeVerdict(body.response ?? "");
    } catch (err) {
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
