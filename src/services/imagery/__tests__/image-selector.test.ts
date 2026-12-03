import { describe, expect, it, vi } from "vitest";

import {
  imageMetaOf,
  selectPostImage,
} from "@/services/imagery/image-selector";
import type { ImageProbe } from "@/services/imagery/image-probe";
import type { NewsItem } from "@/types";
import { jpegBytes, pngBytes, webpBytes } from "./fixtures";
import {
  detectImageFormat,
  readImageDimensions,
} from "@/services/imagery/image-sniff";

function fakeProbe(map: Record<string, Buffer | string>): ImageProbe {
  return vi.fn(async (url: string) => {
    const v = map[url];
    if (v === undefined || typeof v === "string") {
      return { ok: false as const, reason: v ?? "HTTP 404" };
    }
    const format = detectImageFormat(v);
    const dims = readImageDimensions(v, format);
    return {
      ok: true as const,
      data: v,
      facts: {
        format,
        width: dims?.width ?? null,
        height: dims?.height ?? null,
        bytes: v.byteLength,
        animated: false,
      },
    };
  });
}

const item = (over: Partial<NewsItem> = {}): NewsItem => ({
  title: "Nvidia lança chip Blackwell para data centers",
  summary: "Resumo",
  url: "https://portal.com/n",
  canonicalUrl: "https://portal.com/n",
  source: "Portal",
  publishedAt: new Date("2026-12-01"),
  ...over,
});

describe("selectPostImage", () => {
  it("troca a imagem webp do feed pela og:image JPEG válida", async () => {
    const probe = fakeProbe({
      "https://cdn.p.com/feed.jpg": webpBytes(), // .jpg que na verdade é webp
      "https://cdn.p.com/og-blackwell.jpg": jpegBytes(1200, 675),
    });
    const sel = await selectPostImage(
      item({
        imageUrl: "https://cdn.p.com/feed.jpg",
        imageCandidates: [
          { url: "https://cdn.p.com/og-blackwell.jpg", origin: "og" },
        ],
      }),
      { probe },
    );
    expect(sel.chosen?.url).toBe("https://cdn.p.com/og-blackwell.jpg");
    expect(sel.chosen?.format).toBe("jpeg");
    expect(
      sel.rejected.find((r) => r.url.endsWith("feed.jpg"))?.reason,
    ).toMatch(/WEBP/);
  });

  it("sem nenhuma válida → null (capa sem foto), com os motivos", async () => {
    const probe = fakeProbe({
      "https://cdn.p.com/a.jpg": pngBytes(300, 200),
      "https://cdn.p.com/b.jpg": "HTTP 403",
    });
    const sel = await selectPostImage(
      item({
        imageCandidates: [
          { url: "https://cdn.p.com/a.jpg", origin: "og" },
          { url: "https://cdn.p.com/b.jpg", origin: "twitter" },
          { url: "https://cdn.p.com/c.avif", origin: "article" },
        ],
      }),
      { probe },
    );
    expect(sel.chosen).toBeNull();
    expect(sel.rejected).toHaveLength(3);
    // .avif nem chega a ser baixada
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("juiz visual reprova a 1ª e a seleção cai para a próxima", async () => {
    const probe = fakeProbe({
      "https://cdn.p.com/og.jpg": jpegBytes(1600, 900),
      "https://cdn.p.com/foto2.jpg": jpegBytes(1200, 800),
    });
    const judge = {
      id: "fake",
      judge: vi
        .fn()
        .mockResolvedValueOnce({ suitable: false, reason: "só o logotipo" })
        .mockResolvedValueOnce({ suitable: true, reason: "mostra o chip" }),
    };
    const sel = await selectPostImage(
      item({
        imageCandidates: [
          { url: "https://cdn.p.com/og.jpg", origin: "og" },
          { url: "https://cdn.p.com/foto2.jpg", origin: "article" },
        ],
      }),
      { probe, judge },
    );
    expect(sel.chosen?.url).toBe("https://cdn.p.com/foto2.jpg");
    expect(sel.chosen?.judgeReason).toBe("mostra o chip");
    expect(sel.judge).toBe("fake");
  });

  it("juiz que falha (null) não reprova — vale a heurística", async () => {
    const probe = fakeProbe({
      "https://cdn.p.com/og.jpg": jpegBytes(1600, 900),
    });
    const judge = { id: "fake", judge: vi.fn().mockResolvedValue(null) };
    const sel = await selectPostImage(
      item({
        imageCandidates: [{ url: "https://cdn.p.com/og.jpg", origin: "og" }],
      }),
      { probe, judge },
    );
    expect(sel.chosen?.url).toBe("https://cdn.p.com/og.jpg");
  });

  it("imageMetaOf limita a lista de rejeitadas", () => {
    const meta = imageMetaOf(
      {
        chosen: null,
        gallery: [],
        rejected: Array.from({ length: 20 }, (_, i) => ({
          url: `u${i}`,
          reason: "x",
        })),
      },
      new Date("2026-12-03T00:00:00Z"),
    );
    expect(meta.rejected).toHaveLength(8);
    expect(meta.checkedAt).toBe("2026-12-03T00:00:00.000Z");
  });
});
