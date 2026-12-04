import { describe, expect, it } from "vitest";
import { clampText, fitSlideText } from "@/services/rendering/template-kit";

const SENTENCE =
  "A Nvidia pausou a produção do chip H20 depois que o governo chinês orientou empresas locais a evitar o modelo.";

describe("clampText", () => {
  it("devolve o texto inteiro quando cabe", () => {
    expect(clampText("  texto   curto ", 40)).toBe("texto curto");
  });

  it("corta no fim de frase quando há uma perto do limite", () => {
    const text = `${SENTENCE} Segunda frase que não cabe no espaço.`;
    expect(clampText(text, SENTENCE.length + 10)).toBe(SENTENCE);
  });

  it("nunca corta no meio da palavra", () => {
    const out = clampText(SENTENCE, 50);
    expect(out.endsWith("…")).toBe(true);
    const words = out.slice(0, -1).split(" ");
    for (const w of words) expect(SENTENCE).toContain(w);
    expect(SENTENCE.startsWith(out.slice(0, -1))).toBe(true);
    expect(SENTENCE[out.length - 1]).toBe(" ");
  });
});

describe("fitSlideText", () => {
  it("mantém texto completo de tamanho normal, sem reticências", () => {
    const body = `${SENTENCE} ${SENTENCE}`;
    const fit = fitSlideText("O chip parou", body, { withPhoto: true });
    expect(fit.leadText).toBe("O chip parou");
    expect(fit.bodyText).toBe(body);
    expect(fit.bodyText.includes("…")).toBe(false);
  });

  it("solta a foto de apoio antes de encolher demais a fonte", () => {
    const body = Array.from({ length: 5 }, () => SENTENCE).join(" ");
    const fit = fitSlideText(SENTENCE, body, { withPhoto: true });
    expect(fit.dropPhoto).toBe(true);
    expect(fit.bodyText).toBe(body);
  });

  it("texto curto mantém a foto e fonte grande", () => {
    const fit = fitSlideText("O chip parou", SENTENCE, { withPhoto: true });
    expect(fit.dropPhoto).toBeFalsy();
    expect(fit.bodySize).toBeGreaterThanOrEqual(34);
  });
});
