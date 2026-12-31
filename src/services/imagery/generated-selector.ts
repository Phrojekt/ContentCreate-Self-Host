// Seletor de imagem do modo GERADO (DEC-042): em vez de reaproveitar a foto da
// notícia (direito de imagem), cria uma ilustração própria por IA local para a
// capa e algumas para os slides internos. Mesma assinatura do seletor de fotos
// (`ImageSelection`), então pipeline, backfill e Revisão não mudam.

import { GALLERY_MAX } from "@/constants/rendering";
import { logger } from "@/lib/logger";
import type { ImageSelection, NewsItem, PostImageChoice } from "@/types";
import type { ConceptWriter } from "./concept-writer";
import type { ImageGenerator } from "./comfyui-generator";
import type { ImageInspector } from "./ollama-vision-judge";
import { DEFAULT_CONCEPT } from "./image-prompt";
import { generatedUrl, saveGenerated } from "./generated-store";
import { composeImagePrompt } from "./image-prompt";
import { webpToJpeg } from "./image-transcode";
import sharp from "sharp";

export const COVER_SIZE = { width: 1024, height: 1024 } as const;
/** Paisagem (aspecto ≥ GALLERY_MIN_ASPECT) para a faixa dos slides internos. */
export const SUPPORT_SIZE = { width: 1216, height: 832 } as const;

export interface GeneratedSelectorDeps {
  generator: ImageGenerator;
  concepts: ConceptWriter;
  /** Conceito de reserva da marca (DEC-048). */
  reserveConcept?: string;
  /** Quantas imagens de apoio gerar além da capa (0–GALLERY_MAX). */
  supportCount: number;
  /** Confere a imagem pronta (texto, bandeira, logo, gente). Ausente → sem conferência. */
  inspector?: ImageInspector;
}

/** PNG/WebP do gerador → JPEG 90 (leve, aceito pelo renderer). */
async function toJpeg(raw: Buffer): Promise<Buffer | null> {
  try {
    return await sharp(raw)
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    return (await webpToJpeg(raw))?.data ?? null;
  }
}

/** Tentativas por imagem: o conceito original e, se reprovado, o genérico. */
const MAX_ATTEMPTS = 2;

async function makeOne(
  deps: GeneratedSelectorDeps,
  concept: string,
  role: "cover" | "support",
  index: number,
  alt: string,
): Promise<PostImageChoice | null> {
  const size = role === "cover" ? COVER_SIZE : SUPPORT_SIZE;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const prompt = composeImagePrompt(
      attempt === 0 ? concept : (deps.reserveConcept ?? DEFAULT_CONCEPT),
      role,
      index,
    );
    const raw = await deps.generator.generate({ prompt, ...size });
    if (!raw) return null; // gerador fora do ar: não adianta repetir
    const jpeg = await toJpeg(raw);
    if (!jpeg) continue;
    const verdict = await deps.inspector?.inspect(jpeg);
    if (verdict?.problem) {
      logger.info(
        { reason: verdict.reason, attempt },
        "Imagem gerada reprovada na inspeção — tentando de novo",
      );
      continue;
    }
    const file = await saveGenerated(jpeg);
    return {
      url: generatedUrl(file),
      origin: "generated",
      format: "jpeg",
      ...size,
      bytes: jpeg.byteLength,
      score: 100,
      relevance: 1,
      judgeReason: "ilustração gerada por IA local",
      alt,
    };
  }
  return null;
}

export async function selectGeneratedImage(
  item: NewsItem,
  deps: GeneratedSelectorDeps,
): Promise<ImageSelection> {
  const support = Math.max(0, Math.min(deps.supportCount, GALLERY_MAX));
  const concepts = await deps.concepts(item, 1 + support);
  const first = concepts[0] ?? "";
  const cover = await makeOne(deps, first, "cover", 0, item.title);
  if (!cover) {
    logger.warn(
      { title: item.title },
      "Imagem gerada indisponível — capa sem imagem",
    );
    return {
      chosen: null,
      gallery: [],
      rejected: [
        {
          url: "(gerada)",
          reason:
            "gerador de imagens indisponível ou imagem reprovada na inspeção",
        },
      ],
      judge: deps.generator.id,
    };
  }
  const gallery: PostImageChoice[] = [];
  for (let i = 0; i < support; i++) {
    const g = await makeOne(
      deps,
      concepts[i + 1] ?? first,
      "support",
      i,
      item.title,
    );
    if (g) gallery.push(g);
  }
  return { chosen: cover, gallery, rejected: [], judge: deps.generator.id };
}
