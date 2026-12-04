// Gerador de imagens local via ComfyUI (DEC-042): sem custo, nada sai da
// máquina. O fluxo (workflow) é um JSON no formato API do ComfyUI com os
// marcadores "{{PROMPT}}", "{{WIDTH}}", "{{HEIGHT}}" e "{{SEED}}" — trocar de
// modelo (FLUX, SDXL…) é trocar o JSON, não o código. Fail-safe: devolve `null`.

import { randomInt, randomUUID } from "node:crypto";

import { logger } from "@/lib/logger";

export interface ImageGenerator {
  readonly id: string;
  generate(input: {
    prompt: string;
    width: number;
    height: number;
  }): Promise<Buffer | null>;
}

export interface ComfyUiOptions {
  baseUrl: string;
  /** Workflow em formato API (objeto já lido do JSON). */
  workflow: Record<string, unknown>;
  timeoutMs?: number;
  pollMs?: number;
  fetchFn?: typeof fetch;
}

/** Troca os marcadores do workflow (profundidade livre); não muta a entrada. */
export function fillWorkflow(
  node: unknown,
  vars: { prompt: string; width: number; height: number; seed: number },
): unknown {
  if (typeof node === "string") {
    if (node === "{{WIDTH}}") return vars.width;
    if (node === "{{HEIGHT}}") return vars.height;
    if (node === "{{SEED}}") return vars.seed;
    return node.includes("{{PROMPT}}")
      ? node.split("{{PROMPT}}").join(vars.prompt)
      : node;
  }
  if (Array.isArray(node)) return node.map((n) => fillWorkflow(n, vars));
  if (node && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => [k, fillWorkflow(v, vars)]),
    );
  }
  return node;
}

interface HistoryImage {
  filename: string;
  subfolder?: string;
  type?: string;
}

/** Primeira imagem de saída de um item do /history, se já terminou. */
export function firstOutputImage(entry: unknown): HistoryImage | null {
  const outputs = (entry as { outputs?: Record<string, unknown> } | undefined)
    ?.outputs;
  if (!outputs) return null;
  for (const out of Object.values(outputs)) {
    const images = (out as { images?: HistoryImage[] }).images;
    if (Array.isArray(images) && images[0]?.filename) return images[0];
  }
  return null;
}

export class ComfyUiGenerator implements ImageGenerator {
  readonly id = "comfyui";
  private readonly base: string;
  private readonly fetchFn: typeof fetch;
  private failures = 0;

  constructor(private readonly options: ComfyUiOptions) {
    this.base = options.baseUrl.replace(/\/$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async generate(input: {
    prompt: string;
    width: number;
    height: number;
  }): Promise<Buffer | null> {
    // Disjuntor: ComfyUI fora do ar não pode travar a esteira a cada imagem.
    if (this.failures >= 2) return null;
    const deadline = Date.now() + (this.options.timeoutMs ?? 180_000);
    try {
      const workflow = fillWorkflow(this.options.workflow, {
        ...input,
        seed: randomInt(0, 2 ** 31),
      });
      const queued = await this.fetchFn(`${this.base}/prompt`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: workflow, client_id: randomUUID() }),
      });
      if (!queued.ok) throw new Error(`/prompt HTTP ${queued.status}`);
      const { prompt_id: promptId } = (await queued.json()) as {
        prompt_id?: string;
      };
      if (!promptId) throw new Error("ComfyUI não devolveu prompt_id");

      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, this.options.pollMs ?? 1500));
        const res = await this.fetchFn(`${this.base}/history/${promptId}`);
        if (!res.ok) continue;
        const history = (await res.json()) as Record<string, unknown>;
        const image = firstOutputImage(history[promptId]);
        if (!image) continue;
        const qs = new URLSearchParams({
          filename: image.filename,
          subfolder: image.subfolder ?? "",
          type: image.type ?? "output",
        });
        const view = await this.fetchFn(`${this.base}/view?${qs}`);
        if (!view.ok) throw new Error(`/view HTTP ${view.status}`);
        this.failures = 0;
        return Buffer.from(await view.arrayBuffer());
      }
      throw new Error("tempo esgotado gerando a imagem");
    } catch (err) {
      this.failures++;
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        "ComfyUI indisponível ou falhou — sem imagem gerada",
      );
      return null;
    }
  }
}
