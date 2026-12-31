// Barrel + composition root da camada de imagem da capa (DEC-034).
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getDraftImageContext } from "@/services/storage/draft-store";
import { saveNewsItemImage } from "@/services/storage/news-item-store";
import type { DraftImageDeps } from "./draft-image";
import type { NewsItem, ImageSelection } from "@/types";
import type { AppSettingsData } from "@/lib/settings-schema";
import { getEffectiveSettings } from "@/services/settings/settings-store";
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
  uploadDraftImage,
} from "./draft-image";
export type { DraftImageDeps, DraftImageOptions } from "./draft-image";
export { probeImage } from "./image-probe";
export type { ImageProbe, ProbeResult } from "./image-probe";
export { extractImageCandidates } from "./image-candidates";
export { detectImageFormat, mimeOf, readImageDimensions } from "./image-sniff";

/** Juiz visual (DEC-041): ligado por padrão; OLLAMA_VISION_MODEL=off desliga. */
export function buildImageJudge(
  mode: "news" | "stock" = "news",
): ImageJudge | undefined {
  const model = resolveVisionModel(env.OLLAMA_VISION_MODEL);
  if (!model) return undefined;
  return new OllamaVisionJudge({
    model,
    mode,
    ...(env.OLLAMA_URL ? { baseUrl: env.OLLAMA_URL } : {}),
  });
}

import { ComfyUiGenerator, type ImageGenerator } from "./comfyui-generator";
import { ollamaImageInspector } from "./ollama-vision-judge";
import { ollamaConceptWriter } from "./concept-writer";
import { selectGeneratedImage } from "./generated-selector";
import { texturesDir } from "./brand-look";
import { selectStockImage } from "./stock-selector";
import { ollamaStockQueryWriter } from "./stock-query";
import {
  OpenverseSource,
  PexelsSource,
  PixabaySource,
  type StockSource,
} from "./stock-source";

/** Imagens de reserva da marca (DEC-048). */
type Imagery = AppSettingsData["imagery"];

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
export function buildGeneratedSelector(
  imagery: Imagery,
  options: { supportCount?: number } = {},
): ImageSelector {
  const generator = buildImageGenerator();
  const concepts = ollamaConceptWriter({
    reserve: imagery.fallbackConcept,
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
          reserveConcept: imagery.fallbackConcept,
          supportCount: options.supportCount ?? env.IMAGE_GEN_SUPPORT,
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

/** Seletor do modo BANCO DE IMAGENS (DEC-043): Pexels → Pixabay (com chave) → Openverse. */
export function buildStockSelector(
  imagery: Imagery,
  options: { shuffle?: boolean } = {},
): ImageSelector {
  const sources: StockSource[] = [
    ...(env.PEXELS_API_KEY
      ? [new PexelsSource({ apiKey: env.PEXELS_API_KEY })]
      : []),
    ...(env.PIXABAY_API_KEY
      ? [new PixabaySource({ apiKey: env.PIXABAY_API_KEY })]
      : []),
    new OpenverseSource(),
  ];
  const queries = ollamaStockQueryWriter({
    reserve: imagery.fallbackQueries,
    model: env.OLLAMA_MODEL ?? "qwen2.5:7b",
    ...(env.OLLAMA_URL ? { baseUrl: env.OLLAMA_URL } : {}),
  });
  const judge = buildImageJudge("stock");
  // Vive enquanto o seletor vive (uma rodada da esteira): sem foto repetida entre posts.
  const recent = new Set<string>();
  return (item) =>
    selectStockImage(item, {
      sources,
      queries,
      supportCount: env.IMAGE_GEN_SUPPORT,
      treatment: env.STOCK_TREATMENT,
      texturesDir: texturesDir(),
      ...(judge ? { judge } : {}),
      ...(options.shuffle ? { shuffle: true } : {}),
      recent,
    });
}

export function buildImageSelector(imagery: Imagery): ImageSelector {
  if (env.IMAGE_SOURCE === "stock") return buildStockSelector(imagery);
  if (env.IMAGE_SOURCE === "generated") return buildGeneratedSelector(imagery);
  const judge = buildImageJudge();
  return (item) => selectPostImage(item, judge ? { judge } : {});
}

/**
 * Composição default da troca manual de foto (Revisão/editor — DEC-034/045).
 * Só imagem PRÓPRIA: o pedido escolhe banco de imagens ou IA local (ComfyUI);
 * sem escolha, segue IMAGE_SOURCE (generated → IA; o resto → banco).
 * Seletores criados só quando pedidos (o da IA lê o workflow do disco).
 */
export function buildDraftImageDeps(): DraftImageDeps {
  return {
    load: getDraftImageContext,
    save: saveNewsItemImage,
    defaultMode: env.IMAGE_SOURCE === "generated" ? "generated" : "stock",
    generate: async (item, mode, brandId) => {
      const { imagery } = await getEffectiveSettings(brandId);
      return mode === "generated"
        ? // Pedido manual: 1 imagem (~30 s), não a capa + apoio da esteira.
          buildGeneratedSelector(imagery, { supportCount: 0 })(item)
        : buildStockSelector(imagery, { shuffle: true })(item);
    },
  };
}
