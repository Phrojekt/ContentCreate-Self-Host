import { describe, expect, it, vi } from "vitest";

import { SatoriRenderer } from "@/services/rendering/satori-renderer";
import type { PostData } from "@/types";

// Assinatura PNG (8 bytes). Prova que o pipeline Satori→SVG→resvg gerou raster.
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(buffer: Buffer): boolean {
  return PNG_MAGIC.every((byte, i) => buffer[i] === byte);
}

const baseData: PostData = {
  shortTitle: "Brasil registra recorde de energia solar em 2026",
  sourceCredit: "Portal Energia",
  date: "17 de junho de 2026",
};

describe("SatoriRenderer (integração)", () => {
  it("renderiza um PNG 1080x1080 sem imagem de fundo", async () => {
    const renderer = new SatoriRenderer();
    const image = await renderer.render(baseData, { format: "square" });

    expect(isPng(image.buffer)).toBe(true);
    expect(image.width).toBe(1080);
    expect(image.height).toBe(1080);
    expect(image.format).toBe("square");
  }, 20_000);

  it("renderiza retrato 1080x1350", async () => {
    const renderer = new SatoriRenderer();
    const image = await renderer.render(baseData, { format: "portrait" });
    expect(isPng(image.buffer)).toBe(true);
    expect(image.height).toBe(1350);
  }, 20_000);

  it("cai para fundo sólido quando a imagem de fundo falha (robustez)", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("rede indisponível"));
    const renderer = new SatoriRenderer({ fetchFn });

    const image = await renderer.render(
      { ...baseData, backgroundImageUrl: "https://inalcancavel.example/x.jpg" },
      { format: "square" },
    );

    expect(isPng(image.buffer)).toBe(true);
    expect(fetchFn).toHaveBeenCalledOnce();
  }, 20_000);

  it("cai para fundo sólido quando a imagem é webp (sem decoder confiável no resvg — capa saía quebrada)", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/webp" },
      }),
    );
    const renderer = new SatoriRenderer({ fetchFn });

    const image = await renderer.render(
      { ...baseData, backgroundImageUrl: "https://cdn.example/foto.webp" },
      { format: "square" },
    );

    expect(isPng(image.buffer)).toBe(true);
    expect(fetchFn).toHaveBeenCalledOnce();
  }, 20_000);

  it("imagem que falha NÃO tira o estilo, a categoria nem o contador da capa (regressão)", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "image/webp" },
      }),
    );
    const renderer = new SatoriRenderer({ fetchFn });
    const cover: PostData = {
      ...baseData,
      style: "editorial",
      variant: "data",
      teaser:
        "Uma frase de apoio longa o bastante para aparecer na capa do post.",
      position: { index: 1, total: 5 },
    };

    const withBrokenImage = await renderer.render(
      { ...cover, backgroundImageUrl: "https://cdn.example/foto.webp" },
      { format: "square" },
    );
    const withoutImage = await renderer.render(cover, { format: "square" });
    const terminal = await renderer.render(
      { ...cover, style: "terminal" },
      { format: "square" },
    );

    // Igual à capa sem foto no MESMO estilo — e diferente do Terminal.
    expect(withBrokenImage.buffer.equals(withoutImage.buffer)).toBe(true);
    expect(withBrokenImage.buffer.equals(terminal.buffer)).toBe(false);
  }, 30_000);

  it("foto de apoio quebrada some sozinha; slide de contexto continua renderizando", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("rede"));
    const renderer = new SatoriRenderer({ fetchFn });
    const ctx: PostData = {
      ...baseData,
      slideType: "context",
      lead: "Contexto",
      body: "Um parágrafo de contexto que explica o assunto do post.",
      position: { index: 2, total: 5 },
    };
    for (const style of ["editorial", "terminal"] as const) {
      const bare = await renderer.render(
        { ...ctx, style },
        { format: "portrait" },
      );
      const broken = await renderer.render(
        { ...ctx, style, supportImageUrl: "https://cdn.example/x.jpg" },
        { format: "portrait" },
      );
      expect(isPng(broken.buffer)).toBe(true);
      expect(broken.buffer.equals(bare.buffer)).toBe(true);
    }
  }, 40_000);
});
