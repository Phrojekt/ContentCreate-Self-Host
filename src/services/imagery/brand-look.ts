// Visual da marca nas fotos de banco (DEC-044): a foto real entra INTACTA (o
// conteúdo não muda — nada de IA redesenhando a cena, que inventa letras e
// detalhes) e recebe, só por composição: correção de cor, tom índigo, uma
// textura de luz abstrata gerada pelo ComfyUI, vinheta e granulado de filme.
// Tudo determinístico por semente: a mesma foto + semente dá o mesmo resultado.

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

export const LOOK_MAX_SIDE = 1600;

/** Pasta das texturas de luz geradas pelo ComfyUI (scripts/make-textures.ts). */
export function texturesDir(): string {
  return join(process.cwd(), "data", "textures");
}

export interface BrandLookOptions {
  /** Textura de luz (PNG/JPEG) a misturar; ausente → só cor, vinheta e grão. */
  texture?: Buffer | null;
  /** Define flip/rotação da textura: variedade sem aleatoriedade. */
  seed?: number;
  /** 0–1: força geral do efeito (1 = visual completo). */
  strength?: number;
}

export interface BrandLookResult {
  data: Buffer;
  width: number;
  height: number;
}

/** Valor determinístico 0–1 a partir de uma semente inteira. */
function unit(seed: number, salt: number): number {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function gradientSvg(width: number, height: number): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<defs>` +
      `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0.35" stop-color="#050816" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#050816" stop-opacity="0.78"/>` +
      `</linearGradient>` +
      `<radialGradient id="v" cx="0.5" cy="0.45" r="0.78">` +
      `<stop offset="0.55" stop-color="#000" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="#000" stop-opacity="0.5"/>` +
      `</radialGradient>` +
      `</defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/>` +
      `<rect width="100%" height="100%" fill="url(#v)"/>` +
      `</svg>`,
  );
}

/** Aplica o visual da marca. `null` se o arquivo não for uma imagem legível. */
export async function applyBrandLook(
  photo: Buffer,
  options: BrandLookOptions = {},
): Promise<BrandLookResult | null> {
  const strength = Math.min(1, Math.max(0, options.strength ?? 1));
  const seed = options.seed ?? 0;
  try {
    // 1) Base: orienta, limita o tamanho e dessatura um pouco (as cores da
    //    marca entram por cima; foto saturada demais briga com elas).
    const { data: base, info } = await sharp(photo, { failOn: "error" })
      .rotate()
      .resize(LOOK_MAX_SIDE, LOOK_MAX_SIDE, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .modulate({
        saturation: 1 - 0.3 * strength,
        brightness: 1 - 0.06 * strength,
      })
      .linear(1 + 0.1 * strength, -10 * strength)
      .jpeg({ quality: 95 })
      .toBuffer({ resolveWithObject: true });
    const { width, height } = info;

    const layers: sharp.OverlayOptions[] = [];

    // 2) Tom índigo da marca (luz suave: tinge sem lavar).
    layers.push({
      input: {
        create: {
          width,
          height,
          channels: 4,
          background: { r: 70, g: 64, b: 220, alpha: 0.5 * strength },
        },
      },
      blend: "soft-light",
    });

    // 3) Textura de luz (gerada pelo ComfyUI), em "screen": só clareia, então
    //    o fundo escuro da textura some e sobram as luzes sobre a foto.
    if (options.texture) {
      let tex = sharp(options.texture).resize(width, height, { fit: "cover" });
      if (unit(seed, 1) > 0.5) tex = tex.flop();
      if (unit(seed, 2) > 0.5) tex = tex.flip();
      layers.push({
        input: await tex
          .linear(0.8 * strength, 0)
          .jpeg({ quality: 92 })
          .toBuffer(),
        blend: "screen",
      });
    }

    // 4) Degradê escuro embaixo (apoia o texto do template) + vinheta.
    layers.push({ input: gradientSvg(width, height), blend: "over" });

    // 5) Granulado de filme: ruído gaussiano em "overlay", bem sutil.
    layers.push({
      input: await sharp({
        create: {
          width,
          height,
          channels: 3,
          background: { r: 128, g: 128, b: 128 },
          noise: { type: "gaussian", mean: 128, sigma: 28 * strength },
        },
      })
        .linear(0.35, 80)
        .jpeg({ quality: 90 })
        .toBuffer(),
      blend: "overlay",
    });

    const data = await sharp(base)
      .composite(layers)
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
    return { data, width, height };
  } catch {
    return null;
  }
}

const TEXTURE_FILE = /\.(png|jpe?g)$/i;

/** Texturas de luz disponíveis na pasta (ordem estável). */
export async function listTextures(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((f) => TEXTURE_FILE.test(f)).sort();
  } catch {
    return [];
  }
}

/** Escolhe uma textura da pasta pela semente; `null` se a pasta está vazia. */
export async function pickTexture(
  dir: string,
  seed: number,
): Promise<Buffer | null> {
  const files = await listTextures(dir);
  if (files.length === 0) return null;
  const file = files[Math.floor(unit(seed, 3) * files.length)]!;
  try {
    return await readFile(join(dir, file));
  } catch {
    return null;
  }
}
