import { describe, expect, it } from "vitest";

import { unsupportedYears, yearsIn } from "@/services/llm/year-check";
import { scoreOutput } from "@/services/llm/quality-scorer";
import type { ContentTarget } from "@/services/llm/content-target";
import type { LlmOutput } from "@/services/llm/llm-provider";

const TODAY = new Date("2026-12-01T12:00:00Z");
const PUBLISHED = new Date("2026-12-01T08:00:00Z");

describe("yearsIn", () => {
  it("acha anos de 4 dígitos e ignora números que não são ano", () => {
    expect(
      yearsIn("Em 2024 e 2025, US$ 2.024 mil, GPT-2024x, 12/2023"),
    ).toEqual(["2024", "2025"]);
  });
});

describe("unsupportedYears", () => {
  it("ano de hoje e da publicação sempre valem", () => {
    expect(
      unsupportedYears("Lançado em 2026", "texto sem ano", { today: TODAY }),
    ).toEqual([]);
    expect(
      unsupportedYears("De 2025", "x", {
        today: TODAY,
        publishedAt: new Date("2025-12-30T00:00:00Z"),
      }),
    ).toEqual([]);
  });

  it("ano antigo que está na matéria vale (linha do tempo real)", () => {
    expect(
      unsupportedYears(
        "O processo começou em 2024.",
        "A ação foi aberta em 2024 e segue na Justiça.",
        { today: TODAY, publishedAt: PUBLISHED },
      ),
    ).toEqual([]);
  });

  it("ano antigo que NÃO está na matéria é reprovado (o modelo 'achou' que era 2024)", () => {
    expect(
      unsupportedYears(
        "Em 2024, a empresa anunciou o modelo.",
        "A empresa anunciou o modelo nesta segunda-feira.",
        { today: TODAY, publishedAt: PUBLISHED },
      ),
    ).toEqual(["2024"]);
  });
});

describe("scoreOutput — guarda de anos (DEC-032)", () => {
  const target: ContentTarget = {
    tier: "medium",
    slideCount: 2,
    minSlideCount: 2,
    minWordsPerSlide: 10,
    maxWordsPerSlide: 60,
    captionSentences: { min: 2, max: 4 },
    captionMinChars: 60,
  };
  const out = (year: string): LlmOutput => ({
    shortTitle: "Empresa lança modelo de IA para análise de dados",
    caption: `A empresa lançou o modelo para analisar dados em ${year}, com foco em custo menor para times pequenos. Fonte: Portal`,
    hashtags: ["ia", "dados", "analytics", "modelo", "tecnologia"],
    slides: [
      {
        lead: "O que foi lançado",
        body: `A empresa lançou o modelo em ${year} para reduzir o custo da análise de dados em equipes pequenas, por isso o preço caiu.`,
      },
      {
        lead: "O que muda agora",
        body: "Você adotaria isso no seu time agora ou esperaria mais evidências? Siga @ia.e.dados para não perder o que vale a sua atenção em IA & Dados.",
      },
    ],
  });
  const source =
    "A empresa lançou nesta segunda-feira um modelo para analisar dados com custo menor.";

  it("ano inventado derruba a nota abaixo do piso e cita o ano", () => {
    const r = scoreOutput(out("2024"), target, "@ia.e.dados", source, {
      today: TODAY,
      publishedAt: PUBLISHED,
    });
    expect(r.breakdown.yearGuard).toBe(0);
    expect(r.total).toBeLessThan(90);
    expect(r.violations.join(" ")).toMatch(/Ano 2024 não aparece na matéria/);
  });

  it("o ano atual passa limpo", () => {
    const r = scoreOutput(out("2026"), target, "@ia.e.dados", source, {
      today: TODAY,
      publishedAt: PUBLISHED,
    });
    expect(r.breakdown.yearGuard).toBe(10);
  });

  it("sem texto-fonte o guarda não pune (nunca pune falta de dado)", () => {
    const r = scoreOutput(out("2024"), target, "@ia.e.dados");
    expect(r.breakdown.yearGuard).toBe(10);
  });
});
