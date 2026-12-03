// Detecção de formato e dimensões pelos BYTES da imagem (DEC-034). Puro.
//
// Por que não confiar na extensão nem no Content-Type: CDNs de notícia servem
// webp/avif numa URL ".jpg" (negociação por `Accept`) e mentem no cabeçalho.
// O resvg não decodifica webp/avif com segurança — a capa sai em branco ou
// corrompida. Os "magic numbers" do arquivo são a única fonte confiável.

import type { ImageFormat } from "@/types/image";

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/** Formato real do arquivo a partir dos primeiros bytes. */
export function detectImageFormat(bytes: Uint8Array): ImageFormat {
  if (bytes.length < 12) return "unknown";

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    ascii(bytes, 1, 3) === "PNG" &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a
  ) {
    return "png";
  }
  const head6 = ascii(bytes, 0, 6);
  if (head6 === "GIF87a" || head6 === "GIF89a") return "gif";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "webp";
  }
  if (ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4);
    if (brand === "avif" || brand === "avis") return "avif";
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand)) return "heic";
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return "bmp";
  if (
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return "ico";
  }
  // SVG é texto: procura a tag no começo do arquivo (BOM/XML prolog/espaços).
  const text = ascii(bytes, 0, Math.min(bytes.length, 512)).toLowerCase();
  if (/^\s*(?:﻿)?(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg/.test(text)) {
    return "svg";
  }
  if (text.includes("<svg")) return "svg";
  return "unknown";
}

/** Mime type correspondente (para o data URI do renderer). */
export function mimeOf(format: ImageFormat): string | null {
  switch (format) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "gif":
      return "image/gif";
    default:
      return null;
  }
}

const u16be = (b: Uint8Array, i: number) =>
  ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u16le = (b: Uint8Array, i: number) =>
  (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u32be = (b: Uint8Array, i: number) =>
  (((b[i] ?? 0) << 24) >>> 0) +
  ((b[i + 1] ?? 0) << 16) +
  ((b[i + 2] ?? 0) << 8) +
  (b[i + 3] ?? 0);

/** Marcadores SOF do JPEG que carregam altura/largura (exclui DHT/JPG/DAC). */
const JPEG_SOF = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function jpegDimensions(
  b: Uint8Array,
): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null; // fora de sincronia → arquivo inválido
    let marker = b[i + 1] ?? 0;
    // Bytes de preenchimento 0xFF antes do marcador.
    while (marker === 0xff && i + 2 < b.length) {
      i++;
      marker = b[i + 1] ?? 0;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // EOI/SOS sem SOF
    if (JPEG_SOF.has(marker)) {
      const height = u16be(b, i + 5);
      const width = u16be(b, i + 7);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    const length = u16be(b, i + 2);
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

/** Largura × altura lidas do cabeçalho (sem decodificar a imagem). */
export function readImageDimensions(
  bytes: Uint8Array,
  format: ImageFormat,
): { width: number; height: number } | null {
  switch (format) {
    case "png": {
      if (bytes.length < 24 || ascii(bytes, 12, 4) !== "IHDR") return null;
      const width = u32be(bytes, 16);
      const height = u32be(bytes, 20);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    case "gif": {
      const width = u16le(bytes, 6);
      const height = u16le(bytes, 8);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    case "jpeg":
      return jpegDimensions(bytes);
    default:
      return null;
  }
}

/**
 * GIF animado (mais de um quadro)? O renderer só usaria o 1º quadro — em geral
 * um quadro de transição ruim. Conta os blocos "Graphic Control Extension".
 */
export function isAnimatedGif(bytes: Uint8Array): boolean {
  let frames = 0;
  for (let i = 13; i + 2 < bytes.length; i++) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
      frames++;
      if (frames > 1) return true;
    }
  }
  return false;
}
