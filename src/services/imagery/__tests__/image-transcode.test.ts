import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { probeImage } from "../image-probe";
import { webpToJpeg } from "../image-transcode";
import { detectImageFormat } from "../image-sniff";

async function realWebp(w = 1200, h = 630): Promise<Buffer> {
  // Ruído para o arquivo passar do piso de bytes (ícone/placeholder).
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 31 + (i >> 7)) & 0xff;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 90 })
    .toBuffer();
}

describe("webpToJpeg", () => {
  it("converte WebP real em JPEG com as mesmas dimensões", async () => {
    const out = await webpToJpeg(await realWebp());
    expect(out).not.toBeNull();
    expect(detectImageFormat(out!.data)).toBe("jpeg");
    expect([out!.width, out!.height]).toEqual([1200, 630]);
  });

  it("lixo vira null (não lança)", async () => {
    expect(await webpToJpeg(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("probeImage com WebP", () => {
  it("entrega JPEG convertido, com fatos do JPEG", async () => {
    const webp = await realWebp();
    const fetchFn = (async () =>
      new Response(new Uint8Array(webp), { status: 200 })) as typeof fetch;
    const r = await probeImage("https://cdn.exemplo.com/foto", { fetchFn });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.facts.format).toBe("jpeg");
      expect(detectImageFormat(r.data)).toBe("jpeg");
      expect(r.facts.width).toBe(1200);
    }
  });
});
