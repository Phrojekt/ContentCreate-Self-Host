// Foto enviada pelo dono do computador (DEC-047). O arquivo nunca é guardado
// como veio: é decodificado, girado pelo EXIF, reduzido e regravado em JPEG —
// isso descarta metadados (GPS, aparelho) e qualquer conteúdo disfarçado.
import sharp from "sharp";

import { AppError } from "@/lib/errors";
import {
  IMAGE_MAX_ASPECT,
  IMAGE_MIN_ASPECT,
  IMAGE_MIN_HEIGHT,
  IMAGE_MIN_WIDTH,
  UPLOAD_MAX_BYTES,
} from "@/constants/rendering";
import type { PostImageChoice } from "@/types";
import { generatedUrl, saveGenerated } from "./generated-store";
import { detectImageFormat } from "./image-sniff";

const MAX_SIDE = 1600;
const MAX_INPUT_PIXELS = 60_000_000;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);

const invalid = (message: string) =>
  new AppError(message, 422, "IMAGE_INVALID");

export async function processUpload(
  bytes: Uint8Array,
  save: (jpeg: Buffer) => Promise<string> = saveGenerated,
): Promise<PostImageChoice> {
  if (bytes.length > UPLOAD_MAX_BYTES) {
    throw new AppError(
      `Arquivo grande demais (máximo ${UPLOAD_MAX_BYTES / 1024 / 1024} MB).`,
      413,
      "IMAGE_TOO_LARGE",
    );
  }
  if (!ACCEPTED.has(detectImageFormat(bytes))) {
    throw invalid("Envie uma foto em JPEG, PNG ou WebP.");
  }

  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    out = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw invalid("Não consegui ler essa imagem. O arquivo está corrompido?");
  }

  const { width, height } = out.info;
  if (width < IMAGE_MIN_WIDTH || height < IMAGE_MIN_HEIGHT) {
    throw invalid(
      `Foto pequena demais (${width}×${height}). O mínimo é ${IMAGE_MIN_WIDTH}×${IMAGE_MIN_HEIGHT}.`,
    );
  }
  const aspect = width / height;
  if (aspect < IMAGE_MIN_ASPECT || aspect > IMAGE_MAX_ASPECT) {
    throw invalid(
      "Foto comprida demais: o recorte do slide perderia o assunto.",
    );
  }

  return {
    url: generatedUrl(await save(out.data)),
    origin: "upload",
    format: "jpeg",
    width,
    height,
    bytes: out.data.length,
    score: 100,
    relevance: 1,
  };
}
