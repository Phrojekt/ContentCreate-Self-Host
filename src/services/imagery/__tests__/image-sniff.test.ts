import { describe, expect, it } from "vitest";

import {
  detectImageFormat,
  isAnimatedGif,
  mimeOf,
  readImageDimensions,
} from "@/services/imagery/image-sniff";
import {
  avifBytes,
  gifBytes,
  jpegBytes,
  pngBytes,
  webpBytes,
} from "./fixtures";

describe("detectImageFormat — formato pelos bytes", () => {
  it("reconhece JPEG, PNG e GIF", () => {
    expect(detectImageFormat(jpegBytes(800, 600))).toBe("jpeg");
    expect(detectImageFormat(pngBytes(800, 600))).toBe("png");
    expect(detectImageFormat(gifBytes(800, 600))).toBe("gif");
  });

  it("reconhece webp e avif (excluídos da capa)", () => {
    expect(detectImageFormat(webpBytes())).toBe("webp");
    expect(detectImageFormat(avifBytes())).toBe("avif");
  });

  it("reconhece SVG e lixo", () => {
    expect(
      detectImageFormat(
        Buffer.from('<?xml version="1.0"?>\n<svg xmlns="x"></svg>'),
      ),
    ).toBe("svg");
    expect(
      detectImageFormat(Buffer.from("<html><body>404</body></html>")),
    ).toBe("unknown");
    expect(detectImageFormat(Buffer.alloc(3))).toBe("unknown");
  });

  it("mime só para formatos renderizáveis", () => {
    expect(mimeOf("jpeg")).toBe("image/jpeg");
    expect(mimeOf("webp")).toBeNull();
  });
});

describe("readImageDimensions", () => {
  it("lê PNG, GIF e JPEG (pulando segmentos APP)", () => {
    expect(readImageDimensions(pngBytes(1200, 630), "png")).toEqual({
      width: 1200,
      height: 630,
    });
    expect(readImageDimensions(gifBytes(640, 480), "gif")).toEqual({
      width: 640,
      height: 480,
    });
    expect(readImageDimensions(jpegBytes(1600, 900), "jpeg")).toEqual({
      width: 1600,
      height: 900,
    });
  });

  it("JPEG truncado/corrompido → null", () => {
    expect(
      readImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0x00]), "jpeg"),
    ).toBeNull();
  });
});

describe("isAnimatedGif", () => {
  it("1 quadro = estático; 2+ = animado", () => {
    expect(isAnimatedGif(gifBytes(800, 600, 1))).toBe(false);
    expect(isAnimatedGif(gifBytes(800, 600, 3))).toBe(true);
  });
});
