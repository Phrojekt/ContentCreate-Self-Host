import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { NewsItem } from "@/types";
import { editorialTreatment } from "@/services/imagery/editorial-treatment";
import {
  fallbackQueries,
  parseStockQueries,
  sanitizeQuery,
} from "@/services/imagery/stock-query";
import {
  selectStockImage,
  STOCK_UNAVAILABLE,
  stockCredit,
} from "@/services/imagery/stock-selector";
import {
  parseOpenverse,
  parsePexels,
  parsePixabay,
  type StockPhoto,
  type StockSource,
} from "@/services/imagery/stock-source";
import type { ImageProbe } from "@/services/imagery/image-probe";

const ITEM: NewsItem = {
  title: "Nvidia pausa chip para a China",
  summary:
    "A empresa suspendeu a produção do processador após orientação do governo.",
  url: "https://exemplo.com/a",
  canonicalUrl: "https://exemplo.com/a",
  source: "Exemplo",
  publishedAt: new Date("2026-12-01"),
};

describe("parseOpenverse", () => {
  it("aceita só CC0/domínio público e ignora SVG", () => {
    const photos = parseOpenverse({
      results: [
        {
          id: "a",
          url: "https://cdn/x.jpg",
          license: "cc0",
          width: 2000,
          height: 1300,
          title: "Chip",
          creator: "Ana",
          source: "stocksnap",
          foreign_landing_url: "https://p/a",
        },
        {
          id: "b",
          url: "https://cdn/y.jpg",
          license: "by",
          width: 2000,
          height: 1300,
        },
        {
          id: "c",
          url: "https://cdn/z.svg",
          license: "pdm",
          width: 2000,
          height: 1300,
        },
      ],
    });
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({
      id: "openverse:a",
      license: "CC0",
      provider: "Openverse/stocksnap",
      author: "Ana",
      pageUrl: "https://p/a",
    });
  });

  it("resposta inválida vira lista vazia", () => {
    expect(parseOpenverse(null)).toEqual([]);
    expect(parseOpenverse({ detail: "rate limited" })).toEqual([]);
  });
});

describe("parsePexels", () => {
  it("pede o arquivo redimensionado pelo CDN e guarda o crédito", () => {
    const [p] = parsePexels({
      photos: [
        {
          id: 7,
          width: 6000,
          height: 4000,
          url: "https://pexels.com/photo/7",
          photographer: "Bia",
          alt: "server room",
          src: { original: "https://images.pexels.com/7.jpeg" },
        },
      ],
    });
    expect(p?.url).toBe(
      "https://images.pexels.com/7.jpeg?auto=compress&cs=tinysrgb&w=1600",
    );
    expect(stockCredit(p!)).toBe("Foto: Bia / Pexels (Licença Pexels)");
  });
});

describe("parsePixabay", () => {
  it("usa a imagem grande, guarda o crédito e descarta o que é gerado por IA", () => {
    const photos = parsePixabay({
      hits: [
        {
          id: 11,
          largeImageURL: "https://pixabay.com/get/a_1280.jpg",
          pageURL: "https://pixabay.com/photos/a-11/",
          imageWidth: 5000,
          imageHeight: 3300,
          tags: "server, data center",
          user: "Caio",
        },
        {
          id: 12,
          largeImageURL: "https://pixabay.com/get/b_1280.jpg",
          imageWidth: 4000,
          imageHeight: 3000,
          tags: "robot, ai generated",
          user: "Dani",
        },
        {
          id: 13,
          largeImageURL: "http://inseguro/c.jpg",
          imageWidth: 4000,
          imageHeight: 3000,
          tags: "chip",
        },
      ],
    });
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({
      id: "pixabay:11",
      provider: "Pixabay",
      author: "Caio",
      license: "Licença Pixabay",
    });
    expect(stockCredit(photos[0]!)).toBe(
      "Foto: Caio / Pixabay (Licença Pixabay)",
    );
  });

  it("resposta inválida vira lista vazia", () => {
    expect(parsePixabay(null)).toEqual([]);
    expect(parsePixabay("Invalid API key")).toEqual([]);
  });
});

describe("buscas do banco", () => {
  it("descarta marcas, abstrações e nomes do título", () => {
    expect(sanitizeQuery("1. Server Room Technician")).toBe(
      "server room technician",
    );
    expect(sanitizeQuery("nvidia gpu closeup")).toBeNull();
    expect(sanitizeQuery("future of innovation")).toBeNull();
    expect(sanitizeQuery("china factory", ITEM.title)).toBeNull();
    expect(sanitizeQuery("uma busca com palavras demais aqui")).toBeNull();
  });

  it("lê uma busca por linha, sem repetir", () => {
    expect(
      parseStockQueries(
        "computer chip closeup\ncomputer chip closeup\nfactory worker",
        3,
      ),
    ).toEqual(["computer chip closeup", "factory worker"]);
  });

  it("reserva por palavra-chave do título", () => {
    expect(fallbackQueries(ITEM, 2)[0]).toBe("computer chip closeup");
    // Pedaço de palavra não conta: "cargo" e "autônomo" não são carro.
    const jobs = {
      ...ITEM,
      title: "Economista desiste de cargo; carteira de autônomos cresce",
      summary: "",
    };
    expect(fallbackQueries(jobs, 2, ["newspaper on table"])).toEqual([
      "newspaper on table",
    ]);
    expect(
      fallbackQueries({ ...jobs, title: "Venda de carros sobe" }, 2)[0],
    ).toBe("car dashboard technology");
  });
});

async function jpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 90, g: 120, b: 160 },
    },
  })
    .jpeg()
    .toBuffer();
}

function photo(id: string, width = 1800, height = 1200): StockPhoto {
  return {
    id,
    url: `https://cdn.test/${id}.jpg`,
    pageUrl: `https://bank.test/${id}`,
    width,
    height,
    alt: `foto ${id}`,
    author: "Autor",
    provider: "Banco",
    license: "CC0",
  };
}

describe("editorialTreatment", () => {
  it("mantém a proporção e limita o lado maior a 1600px", async () => {
    const out = await editorialTreatment(await jpeg(3000, 2000), "mono");
    expect(out).toMatchObject({ width: 1600, height: 1067 });
  });
});

describe("selectStockImage", () => {
  const probeOf =
    (sizes: Record<string, [number, number]>): ImageProbe =>
    async (url) => {
      const id = url.split("/").pop()!.replace(".jpg", "");
      const [w, h] = sizes[id] ?? [1800, 1200];
      const data = await jpeg(w, h);
      return {
        ok: true,
        data,
        facts: {
          format: "jpeg",
          width: w,
          height: h,
          bytes: data.byteLength,
          animated: false,
        },
      };
    };

  it("escolhe capa e apoio sem repetir foto, com crédito", async () => {
    const source: StockSource = {
      id: "fake",
      search: async () => [photo("a"), photo("b"), photo("c")],
    };
    const sel = await selectStockImage(ITEM, {
      sources: [source],
      queries: async () => ["computer chip", "factory"],
      supportCount: 2,
      probe: probeOf({}),
    });
    expect(sel.chosen?.origin).toBe("stock");
    expect(sel.chosen?.credit).toBe("Foto: Autor / Banco (CC0)");
    expect(sel.gallery).toHaveLength(2);
    expect(
      new Set([sel.chosen!.alt, ...sel.gallery.map((g) => g.alt)]).size,
    ).toBe(3);
  });

  it("pula a foto reprovada pelo juiz", async () => {
    const source: StockSource = {
      id: "fake",
      search: async () => [photo("ruim"), photo("boa")],
    };
    const sel = await selectStockImage(ITEM, {
      sources: [source],
      queries: async () => ["computer chip"],
      supportCount: 0,
      probe: probeOf({ ruim: [1800, 1201] }),
      judge: {
        id: "juiz",
        judge: async ({ data }) => {
          const meta = await sharp(data).metadata();
          return meta.height === 1201
            ? { suitable: false, reason: "logo" }
            : { suitable: true, reason: "ok" };
        },
      },
    });
    expect(sel.chosen?.alt).toBe("foto boa");
    expect(sel.rejected.some((r) => r.reason === "juiz: logo")).toBe(true);
  });

  it("não repete foto entre posts da mesma rodada", async () => {
    const recent = new Set<string>();
    const deps = {
      sources: [{ id: "fake", search: async () => [photo("a"), photo("b")] }],
      queries: async () => ["computer chip"],
      supportCount: 0,
      probe: probeOf({}),
      recent,
    };
    const first = await selectStockImage(ITEM, deps);
    const second = await selectStockImage(ITEM, deps);
    expect(first.chosen?.alt).toBe("foto a");
    expect(second.chosen?.alt).toBe("foto b");
  });

  it("ignora render/arte digital pelo título (estética de IA)", async () => {
    const render = { ...photo("render"), alt: "Futuristic Data" };
    const sel = await selectStockImage(ITEM, {
      sources: [{ id: "fake", search: async () => [render, photo("real")] }],
      queries: async () => ["data analyst"],
      supportCount: 0,
      probe: probeOf({}),
    });
    expect(sel.chosen?.alt).toBe("foto real");
  });

  it("banco fora do ar marca a seleção para o backfill não apagar a imagem", async () => {
    const sel = await selectStockImage(ITEM, {
      sources: [{ id: "off", search: async () => [] }],
      queries: async () => ["computer chip"],
      supportCount: 1,
    });
    expect(sel.chosen).toBeNull();
    expect(sel.rejected[0]?.url).toBe(STOCK_UNAVAILABLE);
  });
});
