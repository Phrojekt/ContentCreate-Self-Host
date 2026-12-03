import { describe, expect, it } from "vitest";

import {
  distinctNumbers,
  heavySlides,
  unsupportedAlarmTerms,
} from "@/services/llm/framing-check";
import type { SlideContent } from "@/types";

const slide = (
  body: string,
  extra: Partial<SlideContent> = {},
): SlideContent => ({
  lead: "Gancho",
  body,
  ...extra,
});

describe("distinctNumbers", () => {
  it("conta números distintos e ignora anos", () => {
    expect(
      distinctNumbers("Em 2026, 40% de 1.200 empresas; de novo 40%"),
    ).toEqual(["40", "1.200"]);
  });
});

describe("heavySlides", () => {
  it("acusa slide de contexto com 3+ números; stat/comparison são livres", () => {
    const slides = [
      slide("Alta de 10%, 20 empresas e 30 países."),
      slide("Alta de 10%, 20 empresas e 30 países.", { slideType: "stat" }),
      slide("Alta de 10% e 20 empresas."),
    ];
    expect(heavySlides(slides).map((h) => h.index)).toEqual([0]);
  });
});

describe("unsupportedAlarmTerms", () => {
  it("barra alarme que a matéria não usa e libera o que ela diz", () => {
    expect(
      unsupportedAlarmTerms("Urgente: corra antes que acabe!", "texto neutro"),
    ).toEqual(["urgente", "corra"]);
    expect(
      unsupportedAlarmTerms(
        "O pânico tomou o mercado",
        "Houve pânico no mercado",
      ),
    ).toEqual([]);
    expect(unsupportedAlarmTerms("Tudo calmo", undefined)).toEqual([]);
  });
});
