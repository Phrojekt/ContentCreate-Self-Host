import { describe, expect, it } from "vitest";

import {
  evaluateImageFacts,
  imageRelevance,
  prefilterImageUrl,
  preferRasterUrl,
  scoreImage,
} from "@/services/imagery/image-policy";

const c = (url: string, extra = {}) => ({
  url,
  origin: "og" as const,
  ...extra,
});

describe("prefilterImageUrl — peneira antes de baixar", () => {
  it("aceita foto editorial comum", () => {
    expect(
      prefilterImageUrl(c("https://cdn.portal.com/2026/12/chip-nvidia.jpg")),
    ).toBeNull();
  });

  it.each([
    ["https://cdn.portal.com/foto.avif", "extensão"],
    ["https://cdn.portal.com/foto.AVIF", "extensão"],
    ["https://cdn.portal.com/arte.svg", "extensão"],
    ["https://img.portal.com/foto.jpg?fm=avif&w=1200", "força formato"],
    [
      "https://res.cloudinary.com/x/image/upload/f_avif,q_80/foto.jpg",
      "força formato",
    ],
    ["https://portal.com/assets/logo-portal.png", "logo"],
    ["https://portal.com/img/default-share.jpg", "logo"],
    ["https://portal.com/pixel/1x1.gif", "logo"],
    ["https://scontent.cdninstagram.com/v/t51/foto.jpg", "rede social"],
    ["data:image/png;base64,AAAA", "protocolo"],
  ])("descarta %s (%s)", (url) => {
    expect(prefilterImageUrl(c(url))).not.toBeNull();
  });

  it("descarta dimensão declarada minúscula", () => {
    expect(
      prefilterImageUrl(
        c("https://p.com/thumb.jpg", { width: 150, height: 100 }),
      ),
    ).toMatch(/pequena/);
  });
});

describe("evaluateImageFacts — peneira pelos bytes", () => {
  const ok = {
    format: "jpeg" as const,
    width: 1200,
    height: 675,
    bytes: 90_000,
    animated: false,
  };

  it("aprova JPEG 1200×675", () => {
    expect(evaluateImageFacts(ok)).toBeNull();
  });

  it("reprova webp disfarçado de .jpg", () => {
    expect(evaluateImageFacts({ ...ok, format: "webp" })).toMatch(/WEBP/);
  });

  it("reprova baixa resolução, proporção extrema, arquivo mínimo e GIF animado", () => {
    expect(evaluateImageFacts({ ...ok, width: 400, height: 300 })).toMatch(
      /resolução/,
    );
    expect(evaluateImageFacts({ ...ok, width: 3000, height: 600 })).toMatch(
      /proporção/,
    );
    expect(evaluateImageFacts({ ...ok, bytes: 900 })).toMatch(/pequeno/);
    expect(
      evaluateImageFacts({ ...ok, format: "gif", animated: true }),
    ).toMatch(/animado/);
    expect(evaluateImageFacts({ ...ok, width: null })).toMatch(/dimensões/);
  });
});

describe("relevância e nota", () => {
  it("alt que fala da manchete pontua mais que arquivo genérico", () => {
    const title = "Nvidia lança chip Blackwell para data centers";
    const relevant = imageRelevance(
      c("https://p.com/a.jpg", { alt: "Chip Blackwell da Nvidia" }),
      title,
    );
    const generic = imageRelevance(c("https://p.com/IMG_2034.jpg"), title);
    expect(relevant).toBeGreaterThan(0.5);
    expect(generic).toBe(0);
  });

  it("nota premia resolução e proporção próximas do ideal", () => {
    const big = scoreImage(
      c("https://p.com/a.jpg"),
      { width: 1600, height: 1200 },
      0,
    );
    const small = scoreImage(
      c("https://p.com/a.jpg"),
      { width: 640, height: 320 },
      0,
    );
    expect(big).toBeGreaterThan(small);
    expect(big).toBeLessThanOrEqual(100);
  });
});

describe("preferRasterUrl", () => {
  it("pede JPEG a CDNs que negociam o formato pela URL", () => {
    expect(preferRasterUrl("https://c.com/a.jpg?fm=webp&w=1200")).toBe(
      "https://c.com/a.jpg?fm=jpg&w=1200",
    );
    expect(preferRasterUrl("https://c.com/a.jpg")).toBe("https://c.com/a.jpg");
  });
});
