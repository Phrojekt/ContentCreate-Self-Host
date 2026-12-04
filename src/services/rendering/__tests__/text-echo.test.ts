import { describe, expect, it } from "vitest";

import { buildCarouselSlides } from "@/services/rendering/slides";
import {
  isEcho,
  leadEchoesBody,
  pickTeaser,
} from "@/services/rendering/text-echo";
import type { SlideContent } from "@/types";

describe("isEcho", () => {
  it("reconhece a mesma frase com mais ou menos palavras", () => {
    expect(
      isEcho(
        "Telegram lança feed",
        "Telegram lança feed sem algoritmo viciante",
      ),
    ).toBe(true);
    expect(
      isEcho(
        "Meta lança Muse no Brasil",
        "Meta lança agente de IA pessoal Muse no Brasil com uso grátis.",
      ),
    ).toBe(true);
  });

  it("assuntos parecidos com fatos diferentes não são eco", () => {
    expect(
      isEcho("Personalização por temas", "Telegram lança feed sem algoritmo"),
    ).toBe(false);
    expect(isEcho("Risco de danos permanentes", "RTX 3050 ganha 18%")).toBe(
      false,
    );
  });

  it("uma palavra só nunca é eco (nome próprio repetido é normal)", () => {
    expect(isEcho("Pillowfort", "Google lança Pillowfort")).toBe(false);
  });
});

describe("leadEchoesBody", () => {
  it("gancho que é a própria 1ª frase do parágrafo", () => {
    expect(
      leadEchoesBody(
        "A RTX 5080 é 119,6% mais rápida em precisão FP16.",
        "A RTX 5080 é 119,6% mais rápida em precisão FP16, o que significa mais velocidade. Outra frase.",
      ),
    ).toBe(true);
  });

  it("gancho que resume a frase (manchete/lide) fica", () => {
    expect(
      leadEchoesBody(
        "Overclocker usa IA para destravar limite de energia",
        "O overclocker SkatterBencher, com auxílio da IA Claude Code, conseguiu destravar o limite de energia da placa.",
      ),
    ).toBe(false);
  });
});

describe("pickTeaser", () => {
  it("pula a frase da legenda que repete a manchete", () => {
    expect(
      pickTeaser(
        "Meta lança Muse no Brasil",
        "Meta lança agente de IA pessoal Muse no Brasil com uso grátis. O Muse auxilia em tarefas gerais e opera em segundo plano.",
      ),
    ).toBe("O Muse auxilia em tarefas gerais e opera em segundo plano.");
  });

  it("mantém a 1ª frase quando ela acrescenta algo", () => {
    expect(
      pickTeaser(
        "Nvidia RTX 5080: Inteligência Artificial",
        "A GeForce RTX 5080 gerou 79 imagens por minuto em testes de IA. Outra.",
      ),
    ).toBe("A GeForce RTX 5080 gerou 79 imagens por minuto em testes de IA.");
  });

  it("tira rótulo vazado tipo 'Frase 1:'", () => {
    expect(
      pickTeaser("Lançamentos de dezembro", "Frase 1: Rayman volta em 3D."),
    ).toBe("Rayman volta em 3D.");
  });

  it("nenhuma frase serve → sem subtítulo", () => {
    expect(
      pickTeaser("Meta lança Muse no Brasil", "Meta lança o Muse no Brasil."),
    ).toBe("");
  });
});

describe("buildCarouselSlides sem ecos", () => {
  const base = {
    shortTitle: "Meta impõe regras para fotos realistas feitas por IA",
    caption:
      "Meta impõe regras para fotos realistas feitas por IA, garantindo transparência. Perfis precisam de selo.",
    sourceCredit: "Canaltech",
    date: "03/12/2026",
  };
  const s = (over: Partial<SlideContent>): SlideContent => ({
    lead: "",
    body: "Um parágrafo qualquer com fatos novos. Mais uma frase.",
    ...over,
  });

  it("capa sem subtítulo repetido e slides sem gancho repetido", () => {
    const slides = buildCarouselSlides({
      ...base,
      slides: [
        s({
          eyebrow: "O QUE ACONTECEU",
          lead: "Instagram pressionou perfis com conteúdo realista de IA",
          body: "Instagram pressionou perfis com conteúdo realista de IA e exigiu selo. Outra frase.",
        }),
        s({ eyebrow: "SELO", lead: "Perfis precisam do selo de IA" }),
        s({
          slideType: "closing",
          eyebrow: "RESUMO",
          lead: "Meta impõe regras para fotos realistas feitas por IA",
        }),
      ],
    });
    expect(slides[0]!.teaser).toBe("Perfis precisam de selo.");
    expect(slides[1]!.lead).toBeUndefined(); // era a 1ª frase do parágrafo
    expect(slides[1]!.eyebrow).toBe("O QUE ACONTECEU");
    expect(slides[2]!.lead).toBe("Perfis precisam do selo de IA");
    expect(slides[3]!.lead).toBeUndefined(); // era a manchete da capa
  });

  it("rótulo igual ao gancho sai, o gancho fica", () => {
    const slides = buildCarouselSlides({
      ...base,
      slides: [s({ eyebrow: "Novo selo de IA", lead: "Novo selo de IA" })],
    });
    expect(slides[1]!.eyebrow).toBeUndefined();
    expect(slides[1]!.lead).toBe("Novo selo de IA");
  });

  it("número/comparação/citação não são mexidos", () => {
    const slides = buildCarouselSlides({
      ...base,
      slides: [
        s({
          slideType: "stat",
          lead: base.shortTitle,
          stat: { value: "79", label: "imagens/min" },
        }),
      ],
    });
    expect(slides[1]!.lead).toBe(base.shortTitle);
  });
});
