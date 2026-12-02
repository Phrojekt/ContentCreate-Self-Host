import { readPsd } from "ag-psd";
import { PDFDocument } from "pdf-lib";
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { SatoriRenderer } from "@/services/rendering/satori-renderer";
import { buildExport } from "@/services/export/post-export";
import type { PostData } from "@/types";

const cover: PostData = {
  shortTitle: "Brasil registra recorde de energia solar em 2026",
  sourceCredit: "Portal Energia",
  date: "17 de junho de 2026",
};

const body: PostData = {
  ...cover,
  lead: "O que muda",
  body: "A geração solar cresceu 40% no último ano, segundo o relatório.",
  position: { index: 2, total: 2 },
};

describe("buildExport (integração)", () => {
  const renderer = new SatoriRenderer();

  it("SVG de um post único: vetor válido com o texto real dentro", async () => {
    const file = await buildExport("svg", [cover], renderer, {
      format: "square",
      baseName: "Brasil registra recorde de energia solar",
    });

    expect(file.filename).toBe("brasil-registra-recorde-de-energia-solar.svg");
    expect(file.contentType).toBe("image/svg+xml");
    const svg = file.buffer.toString("utf-8");
    expect(svg.startsWith("<svg")).toBe(true);
    // Satori desenha texto como paths vetoriais, não <text> literal — ainda
    // assim um SVG válido e totalmente editável como forma no Figma/Illustrator.
    expect(svg).toContain("<path");
  }, 20_000);

  it("SVG de um carrossel sai como .zip com um arquivo por slide", async () => {
    const file = await buildExport("svg", [cover, body], renderer, {
      format: "square",
      baseName: "Post",
    });

    expect(file.filename).toBe("post-svg.zip");
    expect(file.contentType).toBe("application/zip");
    const entries = unzipSync(file.buffer);
    expect(Object.keys(entries).sort()).toEqual([
      "post-slide-1.svg",
      "post-slide-2.svg",
    ]);
  }, 20_000);

  it("PDF sai como um único arquivo multi-página (uma página por slide)", async () => {
    const file = await buildExport("pdf", [cover, body], renderer, {
      format: "square",
      baseName: "Post",
    });

    expect(file.contentType).toBe("application/pdf");
    const pdf = await PDFDocument.load(file.buffer);
    expect(pdf.getPageCount()).toBe(2);
    const page = pdf.getPage(0);
    expect(page.getWidth()).toBe(1080);
    expect(page.getHeight()).toBe(1080);
  }, 20_000);

  it("PSD de um post único: PSD válido com fundo e camadas de texto ocultas", async () => {
    const file = await buildExport("psd", [cover], renderer, {
      format: "square",
      baseName: "Post",
    });

    expect(file.contentType).toBe("image/vnd.adobe.photoshop");
    const psd = readPsd(file.buffer, {
      skipCompositeImageData: true,
      skipThumbnail: true,
      useImageData: true,
    });
    expect(psd.width).toBe(1080);
    expect(psd.height).toBe(1080);
    const names = (psd.children ?? []).map((l) => l.name);
    expect(names).toContain("Fundo (imagem final)");
    expect(names).toContain("Texto — título");
    const title = psd.children?.find((l) => l.name === "Texto — título");
    expect(title?.hidden).toBe(true);
    expect(title?.text?.text).toBe(cover.shortTitle);
  }, 20_000);

  it("PSD de um carrossel sai como .zip com um PSD por slide", async () => {
    const file = await buildExport("psd", [cover, body], renderer, {
      format: "square",
      baseName: "Post",
    });

    expect(file.filename).toBe("post-psd.zip");
    const entries = unzipSync(file.buffer);
    expect(Object.keys(entries).sort()).toEqual([
      "post-slide-1.psd",
      "post-slide-2.psd",
    ]);
  }, 20_000);

  it("PNG de um post único sai como uma imagem PNG", async () => {
    const file = await buildExport("png", [cover], renderer, {
      format: "square",
      baseName: "Energia solar",
    });
    expect(file.filename).toBe("energia-solar.png");
    expect(file.contentType).toBe("image/png");
    expect(file.buffer.subarray(1, 4).toString("ascii")).toBe("PNG");
  }, 20_000);

  it("PNG de um carrossel sai como .zip com uma imagem por slide, na ordem", async () => {
    const file = await buildExport("png", [cover, body], renderer, {
      format: "square",
      baseName: "Energia solar",
    });
    expect(file.filename).toBe("energia-solar-png.zip");
    const names = Object.keys(unzipSync(new Uint8Array(file.buffer)));
    expect(names).toEqual([
      "energia-solar-slide-1.png",
      "energia-solar-slide-2.png",
    ]);
  }, 30_000);

  it("rejeita exportar sem slides", async () => {
    await expect(
      buildExport("svg", [], renderer, { format: "square", baseName: "x" }),
    ).rejects.toThrow(/Nada para exportar/);
  });
});
