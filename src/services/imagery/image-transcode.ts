// Conversão de WebP → JPEG (DEC-039). O renderer (resvg) não decodifica WebP e
// vários CDNs (ex.: Canaltech/Thumbor assinado) só entregam WebP — a URL não
// pode ser trocada. Então a esteira converte no servidor: a regra "sem webp"
// vale para o ARQUIVO que vai ao post, que é sempre JPEG/PNG/GIF.

import sharp from "sharp";

/** Pixels máximos aceitos para decodificar (proteção contra "bomba de pixels"). */
const MAX_INPUT_PIXELS = 40_000_000;
const JPEG_QUALITY = 90;

export interface TranscodedImage {
  data: Buffer;
  width: number;
  height: number;
}

/**
 * Converte WebP estático em JPEG. `null` se o arquivo está corrompido, é
 * animado ou grande demais — quem chama trata como imagem inválida.
 */
export async function webpToJpeg(
  bytes: Uint8Array,
): Promise<TranscodedImage | null> {
  try {
    const input = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await input.metadata();
    if ((meta.pages ?? 1) > 1) return null; // WebP animado
    const { data, info } = await input
      .flatten({ background: "#ffffff" }) // transparência → fundo branco
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}
