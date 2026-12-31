import { describe, expect, it, vi } from "vitest";

import {
  isOwnImage,
  listDraftImageOptions,
  regenerateDraftImage,
  setDraftImage,
  type DraftImageContext,
  type DraftImageDeps,
} from "@/services/imagery/draft-image";

const own = (file: string, extra: Record<string, unknown> = {}) => ({
  url: `/api/generated/${file}.jpg`,
  origin: "stock",
  format: "jpeg",
  width: 1280,
  height: 853,
  bytes: 90_000,
  score: 90,
  relevance: 1,
  credit: "Foto: Fulano / Pixabay (Licença Pixabay)",
  ...extra,
});

const COVER = own("aaaaaaaaaaaaaaaa");
const G1 = own("bbbbbbbbbbbbbbbb");
const G2 = own("cccccccccccccccc", { origin: "generated" });

function meta(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    checkedAt: "2026-12-03T09:00:00.000Z",
    chosen: COVER,
    gallery: [G1, G2],
    rejected: [],
    ...extra,
  });
}

const ctx = (over: Partial<DraftImageContext> = {}): DraftImageContext => ({
  brandId: "default",
  status: "PENDING",
  newsItemId: "n1",
  url: "https://portal.com/materia",
  title: "Nvidia lança chip Blackwell",
  summary: "Resumo",
  source: "Portal",
  publishedAt: new Date("2026-12-01"),
  imageUrl: COVER.url,
  imageMeta: meta(),
  ...over,
});

function deps(over: Partial<DraftImageDeps> = {}): DraftImageDeps {
  return {
    load: vi.fn().mockResolvedValue(ctx()),
    save: vi.fn().mockResolvedValue(undefined),
    now: () => new Date("2026-12-03T10:00:00Z"),
    ...over,
  };
}

function saved(d: DraftImageDeps): {
  url: string | null;
  meta: Record<string, unknown>;
} {
  const call = (d.save as ReturnType<typeof vi.fn>).mock.calls[0]!;
  return {
    url: call[1] as string | null,
    meta: call[2] as Record<string, unknown>,
  };
}

describe("isOwnImage", () => {
  it("só banco/gerada guardada em /api/generated", () => {
    expect(isOwnImage(COVER)).toBe(true);
    expect(isOwnImage(G2)).toBe(true);
    expect(isOwnImage({ ...COVER, origin: "og" })).toBe(false);
    expect(
      isOwnImage({ ...COVER, url: "https://cdn.portal.com/foto.jpg" }),
    ).toBe(false);
    expect(isOwnImage({ ...COVER, url: "/api/generated/../../etc.jpg" })).toBe(
      false,
    );
  });
});

describe("listDraftImageOptions", () => {
  it("oferece só as imagens próprias do rascunho, capa primeiro, marcando a atual", async () => {
    const res = await listDraftImageOptions("d1", deps());
    expect(res.options.map((o) => o.url)).toEqual([COVER.url, G1.url, G2.url]);
    expect(res.options.find((o) => o.current)?.url).toBe(COVER.url);
    expect(res.options[0]?.credit).toContain("Pixabay");
  });

  it("nunca oferece foto do portal, mesmo que esteja no relatório antigo", async () => {
    const legacy = JSON.stringify({
      chosen: {
        url: "https://cdn.p.com/og.jpg",
        origin: "og",
        width: 1200,
        height: 675,
      },
      gallery: [
        {
          url: "https://cdn.p.com/corpo.jpg",
          origin: "article",
          width: 1600,
          height: 1200,
        },
        // Origem "stock" mas URL externa: também não é própria.
        { ...G1, url: "https://cdn.p.com/disfarcada.jpg" },
        G2,
      ],
    });
    const res = await listDraftImageOptions(
      "d1",
      deps({
        load: vi
          .fn()
          .mockResolvedValue(
            ctx({ imageUrl: "https://cdn.p.com/og.jpg", imageMeta: legacy }),
          ),
      }),
    );
    expect(res.options.map((o) => o.url)).toEqual([G2.url]);
  });

  it("rascunho sem relatório não tem opções (e não lê rede nenhuma)", async () => {
    const res = await listDraftImageOptions(
      "d1",
      deps({ load: vi.fn().mockResolvedValue(ctx({ imageMeta: null })) }),
    );
    expect(res.options).toEqual([]);
  });

  it("só rascunho pendente", async () => {
    const d = deps({
      load: vi.fn().mockResolvedValue(ctx({ status: "APPROVED" })),
    });
    await expect(listDraftImageOptions("d1", d)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it("rascunho inexistente: 404", async () => {
    await expect(
      listDraftImageOptions(
        "x",
        deps({ load: vi.fn().mockResolvedValue(null) }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("setDraftImage", () => {
  it("promove uma imagem da galeria e devolve a capa antiga para a galeria", async () => {
    const d = deps();
    const chosen = await setDraftImage("d1", G1.url, d);
    expect(chosen?.url).toBe(G1.url);
    const { url, meta: m } = saved(d);
    expect(url).toBe(G1.url);
    expect(m["manual"]).toBe(true);
    expect((m["chosen"] as { url: string }).url).toBe(G1.url);
    expect((m["gallery"] as { url: string }[]).map((g) => g.url)).toEqual([
      COVER.url,
      G2.url,
    ]);
    // O crédito acompanha a foto.
    expect((m["chosen"] as { credit: string }).credit).toContain("Pixabay");
  });

  it("preserva o interruptor das fotos internas", async () => {
    const d = deps({
      load: vi
        .fn()
        .mockResolvedValue(ctx({ imageMeta: meta({ supportOff: true }) })),
    });
    await setDraftImage("d1", G1.url, d);
    expect(saved(d).meta["supportOff"]).toBe(true);
  });

  it("escolher a capa que já está não grava nada", async () => {
    const d = deps();
    expect((await setDraftImage("d1", COVER.url, d))?.url).toBe(COVER.url);
    expect(d.save).not.toHaveBeenCalled();
  });

  it.each([
    ["link externo colado", "https://outro.com/foto.jpg"],
    ["foto do portal", "https://cdn.p.com/og.jpg"],
    ["rede social", "https://scontent.cdninstagram.com/a.jpg"],
    ["host privado", "http://192.168.0.10/a.jpg"],
    ["imagem própria de OUTRO rascunho", "/api/generated/dddddddddddddddd.jpg"],
    ["caminho forjado", "/api/generated/../../.env"],
  ])("recusa %s", async (_label, url) => {
    const d = deps();
    await expect(setDraftImage("d1", url, d)).rejects.toMatchObject({
      code: "IMAGE_NOT_OWN",
      statusCode: 422,
    });
    expect(d.save).not.toHaveBeenCalled();
  });

  it("null remove a foto, mas guarda a antiga na galeria para voltar", async () => {
    const d = deps();
    expect(await setDraftImage("d1", null, d)).toBeNull();
    const { url, meta: m } = saved(d);
    expect(url).toBeNull();
    expect(m).toMatchObject({ chosen: null, manual: true });
    expect((m["gallery"] as { url: string }[])[0]?.url).toBe(COVER.url);
  });

  it("só rascunho pendente", async () => {
    const d = deps({
      load: vi.fn().mockResolvedValue(ctx({ status: "APPROVED" })),
    });
    await expect(setDraftImage("d1", G1.url, d)).rejects.toMatchObject({
      statusCode: 409,
    });
  });
});

describe("regenerateDraftImage (pedir imagem nova)", () => {
  const N1 = own("1111111111111111", { sourcePage: "https://pixabay.com/p/1" });
  const N2 = own("2222222222222222", { sourcePage: "https://pixabay.com/p/2" });
  const gen = (chosen: unknown, gallery: unknown[] = []) =>
    vi.fn().mockResolvedValue({ chosen, gallery, rejected: [] });

  it("capa: a nova vira capa e as antigas continuam (nada é apagado)", async () => {
    const generate = gen(N1, [N2]);
    const d = deps({ generate });
    const res = await regenerateDraftImage("d1", d, { mode: "stock" });
    expect(res.chosen?.url).toBe(N1.url);
    expect(res.added.map((a) => a.url)).toEqual([N1.url, N2.url]);
    const { url, meta: m } = saved(d);
    expect(url).toBe(N1.url);
    expect((m["gallery"] as { url: string }[]).map((g) => g.url)).toEqual([
      COVER.url,
      G1.url,
      G2.url,
      N2.url,
    ]);
    expect(generate.mock.calls[0]![1]).toBe("stock");
  });

  it("galeria: a capa fica e as novas entram no fim (para o slide escolher)", async () => {
    const d = deps({ generate: gen(N1) });
    await regenerateDraftImage("d1", d, {
      mode: "generated",
      target: "gallery",
      prompt: "  celular   com feed  ",
    });
    const { url, meta: m } = saved(d);
    expect(url).toBe(COVER.url);
    expect((m["gallery"] as { url: string }[]).at(-1)?.url).toBe(N1.url);
    const call = (d.generate as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(call[0].title).toBe("celular com feed");
    expect(call[1]).toBe("generated");
  });

  it("sem descrição usa o assunto da notícia e o modo padrão", async () => {
    const d = deps({ generate: gen(N1), defaultMode: "generated" });
    await regenerateDraftImage("d1", d);
    const call = (d.generate as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(call[0].title).toBe("Nvidia lança chip Blackwell");
    expect(call[1]).toBe("generated");
  });

  it("ignora o que não é próprio ou que o rascunho já tem", async () => {
    const external = { ...N1, url: "https://cdn.x.com/a.jpg" };
    const repeated = own("3333333333333333", {
      sourcePage: "https://pixabay.com/p/9",
    });
    const d = deps({
      load: vi.fn().mockResolvedValue(
        ctx({
          imageMeta: meta({
            gallery: [{ ...G1, sourcePage: "https://pixabay.com/p/9" }],
          }),
        }),
      ),
      generate: gen(external, [repeated, N2]),
    });
    const res = await regenerateDraftImage("d1", d);
    expect(res.added.map((a) => a.url)).toEqual([N2.url]);
  });

  it("nada novo → erro claro, sem gravar", async () => {
    const d = deps({ generate: gen(null) });
    await expect(
      regenerateDraftImage("d1", d, { mode: "generated" }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(d.save).not.toHaveBeenCalled();
  });
});
