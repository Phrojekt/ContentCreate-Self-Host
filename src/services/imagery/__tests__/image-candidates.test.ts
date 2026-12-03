import { describe, expect, it } from "vitest";

import { extractImageCandidates } from "@/services/imagery/image-candidates";

const HTML = `<html><head>
<meta property="og:image" content="https://cdn.p.com/og.jpg?a=1&amp;b=2">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Chip Blackwell">
<meta name="twitter:image" content="/tw.jpg">
<script type="application/ld+json">{"@type":"NewsArticle","image":[{"url":"https://cdn.p.com/ld.jpg"}],
 "publisher":{"logo":{"url":"https://cdn.p.com/logo.png"}}}</script>
</head><body><article>
<img src="data:image/gif;base64,R0lGOD" data-src="https://cdn.p.com/lazy.jpg" alt="Foto do chip" width="800" height="450">
<img srcset="https://cdn.p.com/s-400.jpg 400w, https://cdn.p.com/s-1600.jpg 1600w" src="https://cdn.p.com/s-400.jpg">
</article></body></html>`;

describe("extractImageCandidates", () => {
  const out = extractImageCandidates(HTML, "https://p.com/noticia/1");

  it("lê og:image com entidades decodificadas, dimensões e alt", () => {
    expect(out[0]).toEqual({
      url: "https://cdn.p.com/og.jpg?a=1&b=2",
      origin: "og",
      alt: "Chip Blackwell",
      width: 1200,
      height: 630,
    });
  });

  it("resolve twitter:image relativa e lê JSON-LD sem o logo do publisher", () => {
    expect(
      out.some(
        (c) => c.url === "https://p.com/tw.jpg" && c.origin === "twitter",
      ),
    ).toBe(true);
    expect(
      out.some(
        (c) => c.url === "https://cdn.p.com/ld.jpg" && c.origin === "jsonld",
      ),
    ).toBe(true);
    expect(out.some((c) => c.url.includes("logo.png"))).toBe(false);
  });

  it("no <article>, prefere data-src a placeholder data: e o maior do srcset", () => {
    const article = out.filter((c) => c.origin === "article").map((c) => c.url);
    expect(article).toEqual([
      "https://cdn.p.com/lazy.jpg",
      "https://cdn.p.com/s-1600.jpg",
    ]);
  });
});
