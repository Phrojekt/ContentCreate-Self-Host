import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { HttpArticleExtractor } from "@/services/enrichment/article-extractor";

const ARTICLE =
  "Conteúdo de artigo com tamanho mais que suficiente para ser considerado útil pela extração. ".repeat(
    6,
  );

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

describe("HttpArticleExtractor", () => {
  it("baixa o HTML e extrai o corpo do artigo", async () => {
    const html = `<script type="application/ld+json">{"articleBody":"${ARTICLE}"}</script>`;
    const fetchFn = vi.fn().mockResolvedValue(htmlResponse(html));
    const extractor = new HttpArticleExtractor({ fetchFn });

    const out = await extractor.extract("https://portal.com/noticia");

    expect(out).toContain("Conteúdo de artigo");
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["User-Agent"]).toContain(
      "Mozilla",
    );
  });

  it("retorna null em resposta não-ok (fail-safe)", async () => {
    const extractor = new HttpArticleExtractor({
      fetchFn: vi.fn().mockResolvedValue(htmlResponse("erro", 404)),
    });
    expect(await extractor.extract("https://x.com")).toBeNull();
  });

  it("retorna null quando o content-type não é HTML", async () => {
    const extractor = new HttpArticleExtractor({
      fetchFn: vi.fn().mockResolvedValue(
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    });
    expect(await extractor.extract("https://x.com/api")).toBeNull();
  });

  it("retorna null (não lança) quando o fetch falha", async () => {
    const extractor = new HttpArticleExtractor({
      fetchFn: vi.fn().mockRejectedValue(new Error("timeout")),
    });
    expect(await extractor.extract("https://x.com")).toBeNull();
  });
});

import { extractPublishedDate } from "@/services/enrichment/article-body";
import { enrichWithArticle } from "@/services/enrichment";
import { isStaleByPageDate } from "@/services/processing/selector";

describe("extractPublishedDate (DEC-032)", () => {
  it("lê article:published_time, JSON-LD e <time>", () => {
    expect(
      extractPublishedDate(
        '<meta property="article:published_time" content="2024-03-10T09:00:00Z">',
      )?.getUTCFullYear(),
    ).toBe(2024);
    expect(
      extractPublishedDate(
        '<script type="application/ld+json">{"datePublished":"2023-05-01T00:00:00Z"}</script>',
      )?.getUTCFullYear(),
    ).toBe(2023);
    expect(
      extractPublishedDate(
        '<time datetime="2025-01-02">2 jan</time>',
      )?.getUTCFullYear(),
    ).toBe(2025);
  });

  it("sem data, data inválida ou absurda → null", () => {
    expect(extractPublishedDate("<html></html>")).toBeNull();
    expect(
      extractPublishedDate(
        '<meta property="article:published_time" content="lixo">',
      ),
    ).toBeNull();
    expect(
      extractPublishedDate(
        '<meta property="article:published_time" content="1970-01-01">',
      ),
    ).toBeNull();
  });
});

describe("enrichWithArticle + isStaleByPageDate", () => {
  const item = {
    title: "T",
    summary: "curto",
    url: "https://x.com/a",
    canonicalUrl: "https://x.com/a",
    source: "Portal",
    publishedAt: new Date("2026-12-01T10:00:00Z"),
  };
  const now = new Date("2026-12-01T12:00:00Z");

  it("preenche pageDate a partir do extrator e marca matéria antiga", async () => {
    const out = await enrichWithArticle(
      {
        id: "fake",
        extract: async () => null,
        extractWithDate: async () => ({
          body: null,
          publishedAt: new Date("2024-03-10T09:00:00Z"),
        }),
      },
      item,
    );
    expect(out.pageDate?.getUTCFullYear()).toBe(2024);
    expect(isStaleByPageDate(out, 72, now)).toBe(true);
  });

  it("página recente (ou sem data) não é considerada antiga", () => {
    expect(
      isStaleByPageDate(
        { ...item, pageDate: new Date("2026-11-30T00:00:00Z") },
        72,
        now,
      ),
    ).toBe(false);
    expect(isStaleByPageDate(item, 72, now)).toBe(false);
  });

  it("extrator sem extractWithDate continua funcionando (só o corpo)", async () => {
    const out = await enrichWithArticle(
      { id: "old", extract: async () => "x".repeat(400) },
      item,
    );
    expect(out.content).toBeDefined();
    expect(out.pageDate).toBeUndefined();
  });
});
