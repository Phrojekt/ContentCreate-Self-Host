import { describe, expect, it } from "vitest";

import { quantitiesIn, quantityMismatches } from "@/services/llm/fact-check";
import {
  dropRepeatedSlides,
  repeatedSlidePairs,
} from "@/services/llm/repetition-check";
import { scoreOutput } from "@/services/llm/quality-scorer";
import type { ContentTarget } from "@/services/llm/content-target";
import type { SlideContent } from "@/types";

describe("quantitiesIn", () => {
  it("lê número em dígitos ou por extenso + unidade, em PT e EN", () => {
    const q = quantitiesIn(
      "seis semanas, 6 weeks, US$ 2,3 bilhões, 1.500 empresas em 3 anos",
    );
    expect(q.map((x) => `${x.value} ${x.unit}`)).toEqual([
      "6 semana",
      "6 semana",
      "2.3 bilhão",
      "3 ano",
    ]);
  });
});

describe("quantityMismatches (R1 — DEC-033)", () => {
  it("pega o caso real: 'seis semanas' virou '6 meses'", () => {
    expect(
      quantityMismatches(
        "Anthropic adia treino de IA por 6 meses",
        "A Anthropic adiou em pelo menos seis semanas o pré-treinamento.",
      ),
    ).toEqual([{ post: "6 meses", source: "seis semanas" }]);
  });

  it("pega escala trocada vinda do inglês: million → bilhão", () => {
    expect(
      quantityMismatches(
        "A rodada levantou US$ 2 bilhões.",
        "The startup raised $2 million in its seed round.",
      ),
    ).toEqual([{ post: "2 bilhoes", source: "2 million" }]);
  });

  it("tradução correta, número ausente da fonte ou família diferente não disparam", () => {
    expect(
      quantityMismatches("adiou por 6 semanas", "delayed by six weeks"),
    ).toEqual([]);
    expect(quantityMismatches("em 3 meses", "sem número algum")).toEqual([]);
    expect(
      quantityMismatches("6 meses de teste", "6 bilhões de parâmetros"),
    ).toEqual([]);
  });

  it("mesmo número com as DUAS unidades na fonte: a do post vale", () => {
    expect(
      quantityMismatches(
        "o teste durou 6 meses",
        "o projeto levou 6 semanas de preparo e 6 meses de teste",
      ),
    ).toEqual([]);
  });
});

const slide = (
  lead: string,
  body: string,
  slideType = "context",
): SlideContent => ({
  lead,
  body,
  slideType: slideType as SlideContent["slideType"],
});

/** Carrossel real que repetia o mesmo fato em vários slides (encurtado). */
const repetitive: SlideContent[] = [
  slide(
    "O adiamento",
    "A Anthropic adiou o pré-treinamento do próximo modelo por seis semanas; o início previsto para novembro passou para janeiro de 2027.",
  ),
  slide(
    "O motivo",
    "A decisão veio do temor de roubo de tecnologia pela China, e Amodei afirmou que o adiamento é uma medida preventiva para garantir a segurança dos sistemas.",
  ),
  slide(
    "Antes e depois",
    "Antes do adiamento, o pré-treinamento estava previsto para novembro; agora o início ficou para janeiro de 2027, seis semanas depois.",
  ),
  slide(
    "O que disse o CEO",
    "Amodei afirmou que o adiamento é uma medida preventiva para garantir a segurança dos sistemas e evitar o roubo de tecnologia pela China.",
  ),
  slide("Para fixar", "Você adiaria um projeto por segurança?", "closing"),
];

describe("repeatedSlidePairs (DEC-033)", () => {
  it("acha os pares que repetem o mesmo fato", () => {
    const pairs = repeatedSlidePairs(repetitive, "Anthropic adia treino de IA");
    expect(pairs.map((p) => `${p.a}-${p.b}`)).toEqual(["0-2", "1-3"]);
  });

  it("slides com fatos diferentes sobre o mesmo assunto não são repetição", () => {
    const distinct = [
      slide(
        "O lançamento",
        "A empresa lançou um modelo que lê contratos e entrega um resumo de uma página para o analista.",
      ),
      slide(
        "O número",
        "Em seis meses de teste, o tempo de análise caiu pela metade em dezoito mil pedidos.",
      ),
      slide(
        "A ressalva",
        "Os auditores ainda revisam cada decisão; o modelo não aprova crédito sozinho.",
      ),
      slide("Fecho", "Você usaria isso?", "closing"),
    ];
    expect(repeatedSlidePairs(distinct, "Empresa lança modelo")).toEqual([]);
  });

  it("o fechamento não conta (síntese sobrepõe por natureza)", () => {
    const withClosing = [
      ...repetitive.slice(0, 2),
      slide("Resumo", repetitive[0]!.body, "closing"),
    ];
    expect(repeatedSlidePairs(withClosing)).toEqual([]);
  });
});

describe("dropRepeatedSlides", () => {
  it("tira o repetido de menor valor, mantém o fechamento e o mínimo", () => {
    const out = dropRepeatedSlides(
      repetitive,
      2,
      "Anthropic adia treino de IA",
    );
    expect(out.dropped).toBe(2);
    expect(out.slides.map((s) => s.lead)).toEqual([
      "O adiamento",
      "O motivo",
      "Para fixar",
    ]);
  });

  it("prefere manter o slide de número/citação ao de contexto", () => {
    const withQuote = [...repetitive];
    withQuote[3] = { ...withQuote[3]!, slideType: "quote" };
    const out = dropRepeatedSlides(withQuote, 2, "Anthropic adia treino de IA");
    expect(out.slides.map((s) => s.lead)).toContain("O que disse o CEO");
    expect(out.slides.map((s) => s.lead)).not.toContain("O motivo");
  });

  it("nunca desce abaixo do mínimo", () => {
    expect(dropRepeatedSlides(repetitive, 5).slides).toHaveLength(5);
  });
});

describe("scoreOutput — repetição e unidade trocada", () => {
  const target: ContentTarget = {
    tier: "medium",
    slideCount: 4,
    minSlideCount: 3,
    minWordsPerSlide: 5,
    maxWordsPerSlide: 80,
    captionSentences: { min: 1, max: 4 },
    captionMinChars: 20,
  };
  const base = {
    shortTitle: "Anthropic adia treino de IA por 6 semanas",
    caption:
      "A Anthropic adiou o treino do próximo modelo por segurança. Fonte: Canaltech",
    hashtags: ["ia", "anthropic", "seguranca", "china", "modelos"],
  };

  it("slides repetidos derrubam a nota abaixo do piso e dizem quais são", () => {
    const r = scoreOutput({ ...base, slides: repetitive }, target, "@x");
    expect(r.breakdown.repetition).toBe(0);
    expect(r.total).toBeLessThan(90);
    expect(r.violations.join(" ")).toMatch(/Repetição: slides 1 e 3/);
  });

  it("unidade trocada é erro de fato (teto 70) e cita as duas versões", () => {
    const r = scoreOutput(
      {
        ...base,
        shortTitle: "Anthropic adia treino de IA por 6 meses",
        slides: repetitive,
      },
      target,
      "@x",
      "A Anthropic adiou em pelo menos seis semanas o pré-treinamento do modelo.",
    );
    expect(r.breakdown.factGuard).toBe(0);
    expect(r.total).toBeLessThanOrEqual(70);
    expect(r.violations.join(" ")).toContain(
      '"6 meses" — a matéria diz "seis semanas"',
    );
  });
});
