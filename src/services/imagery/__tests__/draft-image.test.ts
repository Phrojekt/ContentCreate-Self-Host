import { describe, expect, it, vi } from "vitest";

import {
  listDraftImageOptions,
  setDraftImage,
  type DraftImageContext,
  type DraftImageDeps,
} from "@/services/imagery/draft-image";
import type { ImageProbe } from "@/services/imagery/image-probe";
import {
  detectImageFormat,
  readImageDimensions,
} from "@/services/imagery/image-sniff";
import { jpegBytes, pngBytes, webpBytes } from "./fixtures";

function probeFrom(map: Record<string, Buffer>): ImageProbe {
  return vi.fn(async (url: string) => {
    const v = map[url];
    if (!v) return { ok: false as const, reason: "HTTP 404" };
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

const ctx = (over: Partial<DraftImageContext> = {}): DraftImageContext => ({
  status: "PENDING",
  newsItemId: "n1",
  url: "https://portal.com/materia",
  title: "Nvidia lança chip Blackwell",
  summary: "Resumo",
  source: "Portal",
  publishedAt: new Date("2026-12-01"),
  imageUrl: "https://cdn.p.com/og.jpg",
  ...over,
});

function deps(over: Partial<DraftImageDeps> = {}): DraftImageDeps {
  return {
    load: vi.fn().mockResolvedValue(ctx()),
    pageCandidates: vi.fn().mockResolvedValue([
      { url: "https://cdn.p.com/og.jpg", origin: "og" },
      { url: "https://cdn.p.com/corpo.jpg", origin: "article" },
      { url: "https://cdn.p.com/pequena.jpg", origin: "article" },
    ]),
    save: vi.fn().mockResolvedValue(undefined),
    probe: probeFrom({
      "https://cdn.p.com/og.jpg": jpegBytes(1200, 675),
      "https://cdn.p.com/corpo.jpg": jpegBytes(1600, 1200),
      "https://cdn.p.com/pequena.jpg": pngBytes(300, 200),
      "https://outro.com/foto.jpg": jpegBytes(1080, 1080),
      "https://outro.com/falsa.jpg": webpBytes(),
    }),
    now: () => new Date("2026-12-03T10:00:00Z"),
    ...over,
  };
}

describe("listDraftImageOptions", () => {
  it("lista as válidas (marca a atual) e explica as descartadas", async () => {
    const res = await listDraftImageOptions("d1", deps());
    expect(res.options.map((o) => o.url).sort()).toEqual([
      "https://cdn.p.com/corpo.jpg",
      "https://cdn.p.com/og.jpg",
    ]);
    expect(res.options.find((o) => o.current)?.url).toBe(
      "https://cdn.p.com/og.jpg",
    );
    expect(res.rejected[0]?.reason).toMatch(/resolução/);
  });

  it("matéria de rede social não é relida", async () => {
    const d = deps({
      load: vi
        .fn()
        .mockResolvedValue(ctx({ url: "https://www.instagram.com/p/x/" })),
    });
    await listDraftImageOptions("d1", d);
    expect(d.pageCandidates).not.toHaveBeenCalled();
  });

  it("só rascunho pendente", async () => {
    const d = deps({
      load: vi.fn().mockResolvedValue(ctx({ status: "APPROVED" })),
    });
    await expect(listDraftImageOptions("d1", d)).rejects.toMatchObject({
      statusCode: 409,
    });
  });
});

describe("setDraftImage", () => {
  it("revalida e grava a foto escolhida como manual", async () => {
    const d = deps();
    const chosen = await setDraftImage("d1", "https://outro.com/foto.jpg", d);
    expect(chosen?.width).toBe(1080);
    expect(d.save).toHaveBeenCalledWith(
      "n1",
      "https://outro.com/foto.jpg",
      expect.objectContaining({
        manual: true,
        checkedAt: "2026-12-03T10:00:00.000Z",
      }),
    );
  });

  it("recusa webp disfarçado, rede social e host privado", async () => {
    const d = deps();
    await expect(
      setDraftImage("d1", "https://outro.com/falsa.jpg", d),
    ).rejects.toMatchObject({ code: "IMAGE_INVALID" });
    await expect(
      setDraftImage("d1", "https://scontent.cdninstagram.com/a.jpg", d),
    ).rejects.toMatchObject({ code: "IMAGE_SOCIAL_BLOCKED" });
    await expect(
      setDraftImage("d1", "http://192.168.0.10/a.jpg", d),
    ).rejects.toMatchObject({ code: "INVALID_IMAGE_URL" });
    expect(d.save).not.toHaveBeenCalled();
  });

  it("null remove a foto", async () => {
    const d = deps();
    expect(await setDraftImage("d1", null, d)).toBeNull();
    expect(d.save).toHaveBeenCalledWith(
      "n1",
      null,
      expect.objectContaining({ chosen: null, manual: true }),
    );
  });
});
