import { describe, expect, it } from "vitest";

import type { PostData } from "@/types";
import { assignSupportImages } from "../support-images";

const slide = (over: Partial<PostData> = {}): PostData => ({
  shortTitle: "t",
  sourceCredit: "Fonte",
  date: "1 de jan",
  slideType: "context",
  lead: "Contexto",
  body: "Texto do slide de contexto.",
  ...over,
});

describe("assignSupportImages", () => {
  const gallery = [
    { url: "https://a.com/1.jpg" },
    { url: "https://a.com/2.jpg" },
    { url: "https://a.com/3.jpg" },
  ];

  it("não faz nada sem galeria ou com max 0", () => {
    const slides = [slide(), slide()];
    expect(assignSupportImages(slides, [])).toBe(slides);
    expect(assignSupportImages(slides, gallery, 0)).toBe(slides);
  });

  it("nunca põe foto em slides seguidos", () => {
    const slides = [slide(), slide(), slide(), slide(), slide()];
    const out = assignSupportImages(slides, gallery);
    const has = out.map((s) => Boolean(s.supportImageUrl));
    for (let i = 1; i < has.length; i++) {
      expect(has[i] && has[i - 1]).toBe(false);
    }
    expect(has.filter(Boolean).length).toBeGreaterThan(0);
  });

  it("só slides de contexto com corpo recebem foto; cada foto uma vez", () => {
    const slides = [
      slide({ slideType: "stat", body: "x" }),
      slide({ slideType: "quote" }),
      slide({ body: undefined }),
      slide(),
    ];
    const out = assignSupportImages(slides, gallery);
    expect(out[0]!.supportImageUrl).toBeUndefined();
    expect(out[1]!.supportImageUrl).toBeUndefined();
    expect(out[2]!.supportImageUrl).toBeUndefined();
    expect(out[3]!.supportImageUrl).toBeDefined();
    const urls = out.map((s) => s.supportImageUrl).filter(Boolean);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("respeita o máximo e não muta a entrada", () => {
    const slides = [slide(), slide(), slide(), slide(), slide()];
    const out = assignSupportImages(slides, gallery, 1);
    expect(out.filter((s) => s.supportImageUrl).length).toBe(1);
    expect(slides.every((s) => s.supportImageUrl === undefined)).toBe(true);
  });

  it("casa a foto com o slide pelo alt", () => {
    const slides = [
      slide({ body: "Chuva forte alaga ruas da capital paulista" }),
      slide({ body: "Banco central mantém taxa de juros" }),
      slide({ body: "Outro assunto qualquer sobre clima" }),
    ];
    const out = assignSupportImages(
      slides,
      [{ url: "https://a.com/x.jpg", alt: "taxa de juros banco central" }],
      1,
    );
    expect(out[1]!.supportImageUrl).toBe("https://a.com/x.jpg");
  });
});

describe("assignSupportImages com escolha manual (editor)", () => {
  const gallery = [
    { url: "/api/generated/aaaaaaaaaaaaaaaa.jpg" },
    { url: "/api/generated/bbbbbbbbbbbbbbbb.jpg" },
  ];

  it("respeita a foto escolhida e não a repete em outro slide", () => {
    const slides = [
      slide({ supportImageUrl: gallery[0]!.url, photoLocked: true }),
      slide(),
      slide(),
    ];
    const out = assignSupportImages(slides, gallery);
    expect(out[0]!.supportImageUrl).toBe(gallery[0]!.url);
    // Vizinho do escolhido fica sem foto; a outra foto vai para o 3º.
    expect(out[1]!.supportImageUrl).toBeUndefined();
    expect(out[2]!.supportImageUrl).toBe(gallery[1]!.url);
  });

  it("'sem foto' escolhido à mão não recebe foto automática", () => {
    const out = assignSupportImages(
      [slide({ photoLocked: true }), slide(), slide({ photoLocked: true })],
      gallery,
    );
    expect(out[0]!.supportImageUrl).toBeUndefined();
    expect(out[1]!.supportImageUrl).toBe(gallery[0]!.url);
    expect(out[2]!.supportImageUrl).toBeUndefined();
  });
});
