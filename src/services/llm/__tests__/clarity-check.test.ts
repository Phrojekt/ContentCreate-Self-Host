import { describe, expect, it } from "vitest";

import { clarityIssues, sentencesOf } from "@/services/llm/clarity-check";

describe("sentencesOf", () => {
  it("não corta frase em @handle, versão ou número com ponto", () => {
    expect(
      sentencesOf(
        "Siga @ia.e.dados para mais. O gpt-4.1 custa US$ 2.300 por mês.",
      ),
    ).toEqual([
      "Siga @ia.e.dados para mais.",
      "O gpt-4.1 custa US$ 2.300 por mês.",
    ]);
  });
});

describe("clarityIssues (R6)", () => {
  it("aceita parágrafo didático e conectado", () => {
    const body =
      "O banco passou a usar um modelo que resume extratos antes da análise. Por isso, o analista começa o caso sabendo onde estão os riscos. Na prática, cada pedido leva metade do tempo.";
    expect(clarityIssues("Slide 1", body)).toEqual([]);
  });

  it("aponta frases telegráficas", () => {
    const issues = clarityIssues(
      "Slide 2",
      "O modelo chegou ao mercado nesta semana. Mais velocidade. Menos custo.",
    );
    expect(issues.map((i) => i.message).join()).toMatch(/telegráficas/);
  });

  it("aponta ideias soltas sem conectivo", () => {
    const issues = clarityIssues(
      "Slide 3",
      "A empresa lançou o modelo novo. O preço caiu pela metade. Os clientes migraram rapidamente.",
    );
    expect(issues.map((i) => i.message).join()).toMatch(/sem conectivos/);
  });

  it("aponta frase de efeito que não explica e muleta", () => {
    const issues = clarityIssues(
      "Slide 4",
      "Vale ressaltar que o lançamento é um divisor de águas para o setor.",
    );
    const all = issues.map((i) => i.message).join();
    expect(all).toMatch(/divisor de águas/);
    expect(all).toMatch(/vale ressaltar que/);
  });

  it("uma pergunta curta no fechamento não conta como fragmento", () => {
    expect(
      clarityIssues(
        "Slide 6",
        "A IA encurtou a leitura, mas não a responsabilidade. E você? Usaria?",
      ),
    ).toEqual([]);
  });
});
