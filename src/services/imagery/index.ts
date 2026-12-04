// Barrel + composition root da camada de imagem da capa (DEC-034).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { HttpArticleExtractor } from "@/services/enrichment/article-extractor";
import { getDraftImageContext } from "@/services/storage/draft-store";
import { saveNewsItemImage } from "@/services/storage/news-item-store";
import type { DraftImageDeps } from "./draft-image";
import type { NewsItem, ImageSelection } from "@/types";
import { OllamaVisionJudge, resolveVisionModel } from "./ollama-vision-judge";
import { selectPostImage, type ImageJudge } from "./image-selector";

export {
  gatherCandidates,
  imageMetaOf,
  selectPostImage,
} from "./image-selector";
export type { ImageJudge, SelectImageDeps } from "./image-selector";
export {
  listDraftImageOptions,
  regenerateDraftImage,
  setDraftImage,
  setDraftSupportPhotos,
} from "./draft-image";
export type { DraftImageDeps, DraftImageOptions } from "./draft-image";
export { probeImage } from "./image-probe";
export type { ImageProbe, ProbeResult } from "./image-probe";
export { extractImageCandidates } from "./image-candidates";
export { detectImageFormat, mimeOf, readImageDimensions } from "./image-sniff";

/** Juiz visual (DEC-041): ligado por padrão; OLLAMA_VISION_MODEL=off desliga. */
export function buildImageJudge(): ImageJudge | undefined {
  const model = resolveVisionModel(env.OLLAMA_VISION_MODEL);
  if (!model) return undefined;
  return new OllamaVisionJudge({
    model,
    ...(env.OLLAMA_URL ? { baseUrl: env.OLLAMA_URL } : {}),
  });
}

import { ComfyUiGenerator, type ImageGenerator } from "./comfyui-generator";
import { ollamaImageInspector } from "./ollama-vision-judge";
import { ollamaConceptWriter } from "./concept-writer";
import { selectGeneratedImage } from "./generated-selector";

export type ImageSelector = (item: NewsItem) => Promise<ImageSelection>;

/** Seletor default da esteira (sonda HTTP real + juiz, se configurado). */
export function buildImageGenerator(): ImageGenerator | undefined {
  const path =
    env.COMFYUI_WORKFLOW ??
    join(process.cwd(), "config", "comfyui-flux-schnell.workflow.json");
  try {
    const workflow = JSON.parse(readFileSync(path, "utf8")) as Record<
      string,
      unknown
    >;
    return new ComfyUiGenerator({
      baseUrl: env.COMFYUI_URL ?? "http://127.0.0.1:8188",
      workflow,
      ...(env.IMAGE_GEN_TIMEOUT_MS
        ? { timeoutMs: env.IMAGE_GEN_TIMEOUT_MS }
        : {}),
    });
  } catch (err) {
    logger.warn(
      { path, err: err instanceof Error ? err.message : String(err) },
      "Workflow do ComfyUI ilegível — imagens geradas desligadas",
    );
    return undefined;
  }
}

/** Seletor do modo GERADO (DEC-042): ilustração própria, nunca a foto do portal. */
export function buildGeneratedSelector(): ImageSelector {
  const generator = buildImageGenerator();
  const concepts = ollamaConceptWriter({
    model: env.OLLAMA_MODEL ?? "qwen2.5:7b",
    ...(env.OLLAMA_URL ? { baseUrl: env.OLLAMA_URL } : {}),
  });
  const visionModel = resolveVisionModel(env.OLLAMA_VISION_MODEL);
  const inspector = visionModel
    ? ollamaImageInspector({
        model: visionModel,
        ...(env.OLLAMA_URL ? { baseUrl: env.OLLAMA_URL } : {}),
      })
    : undefined;
  return async (item) =>
    generator
      ? selectGeneratedImage(item, {
          generator,
          concepts,
          supportCount: env.IMAGE_GEN_SUPPORT,
          ...(inspector ? { inspector } : {}),
        })
      : {
          chosen: null,
          gallery: [],
          rejected: [
            { url: "(gerada)", reason: "workflow do ComfyUI ilegível" },
          ],
        };
}

export function buildImageSelector(): ImageSelector {
  if (env.IMAGE_SOURCE === "generated") return buildGeneratedSelector();
  const judge = buildImageJudge();
  return (item) => selectPostImage(item, judge ? { judge } : {});
}

/** Composição default da troca manual de foto (Revisão — DEC-034). */
export function buildDraftImageDeps(): DraftImageDeps {
  const extractor = new HttpArticleExtractor();
  return {
    load: getDraftImageContext,
    pageCandidates: async (url) =>
      (await extractor.extractPage(url))?.imageCandidates ?? [],
    save: saveNewsItemImage,
    ...(env.IMAGE_SOURCE === "generated"
      ? { generate: buildGeneratedSelector() }
      : {}),
  };
}
