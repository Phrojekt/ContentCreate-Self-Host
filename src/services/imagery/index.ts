// Barrel + composition root da camada de imagem da capa (DEC-034).
import { env } from "@/lib/env";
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

export type ImageSelector = (item: NewsItem) => Promise<ImageSelection>;

/** Seletor default da esteira (sonda HTTP real + juiz, se configurado). */
export function buildImageSelector(): ImageSelector {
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
  };
}
