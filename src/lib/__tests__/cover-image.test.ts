import { describe, expect, it } from "vitest";

import { coverImageInfo } from "@/lib/cover-image";

describe("coverImageInfo", () => {
  it("sem relatório = foto do feed não verificada", () => {
    const info = coverImageInfo("https://a/x.jpg", null);
    expect(info).toMatchObject({ url: "https://a/x.jpg", checked: false });
  });

  it("lê a escolhida e as descartadas", () => {
    const info = coverImageInfo(
      "https://a/x.jpg",
      JSON.stringify({
        chosen: {
          url: "https://a/x.jpg",
          format: "jpeg",
          width: 1200,
          height: 675,
          origin: "og",
          score: 80,
        },
        rejected: [
          { url: "https://a/y.webp", reason: "formato" },
          { bogus: 1 },
        ],
      }),
    );
    expect(info).toMatchObject({
      checked: true,
      format: "jpeg",
      width: 1200,
      origin: "og",
      score: 80,
      rejected: [{ url: "https://a/y.webp", reason: "formato" }],
    });
  });

  it("detalhes de outra imagem não são atribuídos à atual; JSON quebrado é tolerado", () => {
    const info = coverImageInfo(
      "https://a/nova.jpg",
      JSON.stringify({ chosen: { url: "https://a/velha.jpg", score: 90 } }),
    );
    expect(info.score).toBeNull();
    expect(coverImageInfo(null, "{quebrado").checked).toBe(false);
  });

  it("marca escolha manual", () => {
    expect(
      coverImageInfo(null, JSON.stringify({ chosen: null, manual: true }))
        .manual,
    ).toBe(true);
  });
});
