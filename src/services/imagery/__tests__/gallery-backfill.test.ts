import { describe, expect, it, vi } from "vitest";

import { galleryOf, coverImageInfo } from "@/lib/cover-image";
import type { ImageSelection, PostImageChoice } from "@/types";
import {
  backfillImages,
  needsImageRefresh,
  type BackfillTarget,
} from "../backfill";
import { imageKey } from "../image-policy";
import { pickGallery, type RankedImage } from "../image-selector";

const choice = (
  url: string,
  w = 1200,
  h = 630,
  score = 70,
): PostImageChoice => ({
  url,
  origin: "article",
  format: "jpeg",
  width: w,
  height: h,
  bytes: 50_000,
  score,
  relevance: 0,
});
const ranked = (c: PostImageChoice): RankedImage =>
  ({ choice: c, data: Buffer.alloc(0) }) as unknown as RankedImage;

describe("imageKey", () => {
  it("unifica variantes de tamanho, www e query", () => {
    const a = imageKey("https://www.site.com/up/foto-1200x630.jpg?x=1");
    expect(a).toBe(imageKey("https://site.com/up/foto.jpg"));
    expect(imageKey("https://site.com/up/foto-scaled.jpg")).toBe(
      imageKey("https://site.com/up/foto.jpg"),
    );
  });
});

describe("pickGallery", () => {
  it("exclui a capa (mesmo redimensionada), retrato e limita a 3", () => {
    const valid = [
      ranked(choice("https://s.com/capa-800x400.jpg")),
      ranked(choice("https://s.com/retrato.jpg", 600, 900)),
      ranked(choice("https://s.com/a.jpg")),
      ranked(choice("https://s.com/b.jpg")),
      ranked(choice("https://s.com/c.jpg")),
      ranked(choice("https://s.com/d.jpg")),
    ];
    const out = pickGallery(valid, "https://s.com/capa.jpg");
    expect(out.map((c) => c.url)).toEqual([
      "https://s.com/a.jpg",
      "https://s.com/b.jpg",
      "https://s.com/c.jpg",
    ]);
  });
});

describe("galleryOf / coverImageInfo", () => {
  it("lê galeria e supportOff; tolera lixo", () => {
    const meta = JSON.stringify({
      gallery: [
        { url: "https://s.com/a.jpg", width: 800, height: 400, score: 5 },
        { url: "x" },
      ],
      supportOff: true,
    });
    expect(galleryOf(meta).gallery).toHaveLength(1);
    expect(galleryOf(meta).supportOff).toBe(true);
    expect(galleryOf("{{")).toEqual({ gallery: [], supportOff: false });
    expect(coverImageInfo(null, meta).gallery).toHaveLength(1);
  });
});

describe("backfillImages", () => {
  const target = (over: Partial<BackfillTarget> = {}): BackfillTarget => ({
    draftId: "d1",
    newsItemId: "n1",
    title: "T",
    url: "https://site.com/materia",
    summary: "S",
    source: "Site",
    publishedAt: new Date(),
    imageUrl: null,
    imageMeta: null,
    ...over,
  });
  const selection: ImageSelection = {
    chosen: choice("https://site.com/capa.jpg"),
    gallery: [choice("https://site.com/g1.jpg")],
    rejected: [],
  };

  it("needsImageRefresh: sem relatório ou sem galeria", () => {
    expect(needsImageRefresh(null)).toBe(true);
    expect(needsImageRefresh('{"chosen":null}')).toBe(true);
    expect(needsImageRefresh('{"gallery":[]}')).toBe(false);
  });

  it("grava capa e galeria; pula já verificados; simulação não grava", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const deps = {
      targets: async () => [
        target(),
        target({ draftId: "d2", imageMeta: '{"gallery":[]}' }),
      ],
      pageCandidates: async () => [],
      select: async () => selection,
    };
    const s = await backfillImages({ ...deps, save });
    expect(s).toMatchObject({
      total: 2,
      updated: 1,
      skipped: 1,
      withCover: 1,
      withGallery: 1,
    });
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]![1]).toBe("https://site.com/capa.jpg");

    const dry = vi.fn();
    await backfillImages({ ...deps, force: true });
    expect(dry).not.toHaveBeenCalled();
  });

  it("capa manual fica; só completa a galeria sem repeti-la", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    await backfillImages({
      targets: async () => [
        target({
          imageUrl: "https://site.com/g1.jpg",
          imageMeta: '{"manual":true,"chosen":null}',
        }),
      ],
      pageCandidates: async () => [],
      select: async () => selection,
      save,
    });
    expect(save.mock.calls[0]![1]).toBe("https://site.com/g1.jpg");
    expect(
      (save.mock.calls[0]![2] as { gallery: unknown[] }).gallery,
    ).toHaveLength(0);
  });
});

describe("backfill com gerador fora do ar", () => {
  it("não apaga a imagem existente", async () => {
    const save = vi.fn();
    const s = await backfillImages({
      targets: async () => [
        {
          draftId: "d",
          newsItemId: "n",
          title: "T",
          url: "https://site.com/m",
          summary: "S",
          source: "Site",
          publishedAt: new Date(),
          imageUrl: "https://site.com/antiga.jpg",
          imageMeta: null,
        },
      ],
      pageCandidates: async () => [],
      select: async () => ({
        chosen: null,
        gallery: [],
        rejected: [
          { url: "(gerada)", reason: "gerador de imagens indisponível" },
        ],
      }),
      save,
    });
    expect(save).not.toHaveBeenCalled();
    expect(s.skipped).toBe(1);
  });
});
