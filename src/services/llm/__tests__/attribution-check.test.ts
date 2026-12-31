import { describe, expect, it } from "vitest";

import {
  stripUnsupportedAttributions,
  unsupportedAttributions,
} from "../attribution-check";
import type { LlmOutput } from "../llm-provider";

const SOURCE =
  "MEI terá contribuição maior em 2027. O valor representa 5% do salário mínimo e é recolhido pelo DAS.";

const invented: LlmOutput = {
  shortTitle: "MEI paga mais",
  caption: "A contribuição sobe. Fonte: G1",
  hashtags: [],
  slides: [
    { lead: "Novo valor", body: "A contribuição sobe em 2027." },
    {
      slideType: "quote",
      lead: "Autoridade",
      body: "O reajuste mantém a equidade, conforme declarou o secretário da Previdência. A medida vale para todos.",
      quote: {
        text: "O reajuste é necessário",
        author: "Secretário da Previdência",
        role: "Governo",
      },
    },
    {
      slideType: "closing",
      lead: "Guarde",
      body: "Segundo especialistas, vale se planejar. Salve o post.",
    },
  ],
};

describe("atribuição sem lastro (R1)", () => {
  it("aponta quem a matéria não cita", () => {
    const found = unsupportedAttributions(invented, SOURCE);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain("slide 2");
    expect(found[1]).toContain("especialistas");
  });

  it("tira o slide de citação inventada e a frase, mantendo o fechamento", () => {
    const out = stripUnsupportedAttributions(invented, SOURCE);
    expect(out.slides!.map((s) => s.lead)).toEqual(["Novo valor", "Guarde"]);
    expect(out.slides![1]!.body).toBe("Salve o post.");
    expect(out.caption).toBe(invented.caption);
    expect(unsupportedAttributions(out, SOURCE)).toEqual([]);
  });

  it("aceita quem está na fonte, também em inglês", () => {
    const post: LlmOutput = {
      shortTitle: "T",
      caption: "Segundo o fundador da empresa, o plano mudou.",
      hashtags: [],
      slides: [
        {
          slideType: "quote",
          lead: "Fala",
          body: "Segundo Jensen Huang, a demanda cresce.",
          quote: {
            text: "A demanda cresce",
            author: "Jensen Huang",
            role: "CEO",
          },
        },
      ],
    };
    const english =
      'Jensen Huang, founder and chief executive, said "demand is growing".';
    expect(unsupportedAttributions(post, english)).toEqual([]);
  });

  it("nome de pessoa inventado", () => {
    const post: LlmOutput = {
      shortTitle: "T",
      caption: "Segundo Carlos Andrade, o preço sobe.",
      hashtags: [],
    };
    expect(unsupportedAttributions(post, SOURCE)[0]).toContain(
      "Carlos Andrade",
    );
  });
});
