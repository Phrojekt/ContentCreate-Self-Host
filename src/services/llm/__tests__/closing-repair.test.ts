import { describe, expect, it } from "vitest";

import { repairClosing } from "@/services/llm/closing-repair";
import type { LlmOutput } from "@/services/llm/llm-provider";

const PROFILE = { handle: "@ekolettria", niche: "IA & Dados" };

const GOOD_PARTS = JSON.stringify({
  cta: "enviar",
  eyebrow: "PARA O SEU TIME",
  lead: "Quem cria disputa atenção sozinho",
  consequencia:
    "Quem produz conteúdo vai disputar atenção sem o empurrão do algoritmo",
  pergunta:
    "No seu perfil, o feed cronológico pede mais frequência ou posts mais caprichados? Ou você?",
  chamada: "Manda… para quem cuida das redes no seu time",
});

function output(lastType: "closing" | "context"): LlmOutput {
  return {
    shortTitle: "Telegram lança feed sem algoritmo viciante",
    caption: "x",
    hashtags: [],
    slides: [
      {
        slideType: "context",
        lead: "O feed cronológico do Telegram",
        body: "O Telegram lançou um feed em ordem cronológica, com tags de temas favoritos.",
      },
      {
        slideType: lastType,
        lead: "Resumo",
        body: "O Telegram lançou um feed cronológico com tags de temas favoritos e tradução.",
      },
    ],
  };
}

const completer = (reply: string) => ({
  calls: 0,
  async completeJson() {
    this.calls++;
    return reply;
  },
});

describe("repairClosing", () => {
  it("troca o fechamento-resumo pelas peças do modelo, montadas pelo sistema", async () => {
    const r = await repairClosing(
      output("closing"),
      completer(GOOD_PARTS),
      PROFILE,
      4,
    );
    expect(r.repaired).toBe(true);
    expect(r.check.points).toBe(15);
    const last = r.output.slides!.at(-1)!;
    expect(last.eyebrow).toBe("PARA O SEU TIME");
    expect(last.body).toMatch(/caprichados\? Manda para quem/);
    expect(last.body).not.toMatch(/Ou você|…/);
    expect(last.body).toMatch(/Siga @ekolettria para não perder/);
    expect(r.output.slides).toHaveLength(2);
  });

  it("sem fechamento, acrescenta um quando cabe na faixa", async () => {
    const r = await repairClosing(
      output("context"),
      completer(GOOD_PARTS),
      PROFILE,
      4,
    );
    expect(r.output.slides).toHaveLength(3);
    expect(r.output.slides!.at(-1)!.slideType).toBe("closing");
  });

  it("resposta inválida: devolve o rascunho original", async () => {
    const c = completer("não sei");
    const before = output("closing");
    const r = await repairClosing(before, c, PROFILE, 4);
    expect(r.repaired).toBe(false);
    expect(r.output).toBe(before);
    expect(c.calls).toBe(2);
  });
});
