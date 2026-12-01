import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { leakyFields, repairLanguage } from "@/services/llm/language-repair";
import type { LlmOutput } from "@/services/llm/llm-provider";
import { sanitizeLlmOutput } from "@/services/llm/sanitize";

/** Rascunho real que vazou: título copiado da fonte e citação em inglês. */
function leaky(): LlmOutput {
  return {
    shortTitle: "OpenAI countersues Apple por supostos segredos comerciais",
    caption:
      "A OpenAI rebateu a Apple na Justiça e alega o uso de ex-funcionários. Fonte: The Verge",
    hashtags: ["ia"],
    slides: [
      {
        lead: "Acusações cruzadas",
        body: "Apple acusa OpenAI de competição desleal e a rival responde com outra ação.",
      },
      {
        slideType: "quote",
        lead: "A fala da OpenAI",
        body: "A empresa descreveu o caso com uma imagem forte em sua ação judicial contra a rival.",
        quote: {
          text: "Apple set quite a trap for employees. Bright young minds thought they would work in Cupertino.",
          author: "OpenAI",
          role: "em sua ação judicial",
        },
      },
    ],
  };
}

const completer = (reply: unknown) => ({
  completeJson: vi.fn(async (prompt: string) =>
    prompt.length >= 0 && typeof reply === "string"
      ? reply
      : JSON.stringify(reply),
  ),
});

describe("leakyFields", () => {
  it("acha o título e a citação, e só eles", () => {
    expect(Object.keys(leakyFields(leaky())).sort()).toEqual([
      "s1.quote.text",
      "title",
    ]);
  });

  it("rascunho em português não tem campo vazando", () => {
    const ok: LlmOutput = {
      shortTitle: "OpenAI processa a Apple de volta por segredos comerciais",
      caption: "Fonte: The Verge",
      hashtags: [],
      slides: [{ lead: "Acusações cruzadas", body: "Texto em português." }],
    };
    expect(leakyFields(ok)).toEqual({});
  });
});

describe("repairLanguage", () => {
  it("traduz só os campos afetados e mantém o resto", async () => {
    const c = completer({
      title: "OpenAI rebate a Apple na Justiça por segredos comerciais",
      "s1.quote.text":
        "A Apple armou uma verdadeira armadilha para os funcionários. Jovens talentos achavam que iriam trabalhar em Cupertino.",
    });
    const input = leaky();
    const r = await repairLanguage(input, c);

    expect(r.repaired.sort()).toEqual(["s1.quote.text", "title"]);
    expect(r.failed).toEqual([]);
    expect(r.output.shortTitle).toBe(
      "OpenAI rebate a Apple na Justiça por segredos comerciais",
    );
    expect(r.output.slides![1]!.quote!.text).toContain("armadilha");
    // Resto intacto e a entrada original não é mutada.
    expect(r.output.caption).toBe(input.caption);
    expect(r.output.slides![0]).toEqual(input.slides![0]);
    expect(input.shortTitle).toContain("countersues");
  });

  it("só pede ao modelo os campos que vazam (prompt enxuto)", async () => {
    const c = completer({
      title: "OpenAI rebate a Apple na Justiça por segredos comerciais",
    });
    await repairLanguage(leaky(), c);
    const prompt = c.completeJson.mock.calls[0]![0] as string;
    expect(prompt).toContain("countersues");
    expect(prompt).not.toContain("Acusações cruzadas");
  });

  it("recusa tradução que continua em inglês e mantém o original", async () => {
    const c = completer({
      title: "OpenAI countersues Apple over trade secrets",
      "s1.quote.text": "Apple set a trap. They would never leave Cupertino.",
    });
    const r = await repairLanguage(leaky(), c);
    expect(r.repaired).toEqual([]);
    expect(r.failed.sort()).toEqual(["s1.quote.text", "title"]);
    expect(r.output.shortTitle).toContain("countersues");
  });

  it("recusa resposta vazia", async () => {
    const r = await repairLanguage(
      leaky(),
      completer({ title: "", "s1.quote.text": "" }),
    );
    expect(r.repaired).toEqual([]);
  });

  it("fail-safe: JSON inválido ou erro do modelo não lança", async () => {
    const bad = await repairLanguage(leaky(), completer("isto não é json"));
    expect(bad.repaired).toEqual([]);
    const boom = await repairLanguage(leaky(), {
      completeJson: async () => {
        throw new Error("ollama fora do ar");
      },
    });
    expect(boom.failed.length).toBe(2);
    expect(boom.output.shortTitle).toContain("countersues");
  });

  it("não chama o modelo quando não há inglês", async () => {
    const c = completer({});
    const ok: LlmOutput = {
      shortTitle: "Anthropic adia treino de IA por 6 meses",
      caption: "Fonte: Portal",
      hashtags: [],
      slides: [],
    };
    await repairLanguage(ok, c);
    expect(c.completeJson).not.toHaveBeenCalled();
  });
});

describe("sanitizeLlmOutput — correções determinísticas", () => {
  it("troca 'AI' por 'IA' e 'California' por 'Califórnia' em todos os campos", () => {
    const out = sanitizeLlmOutput({
      shortTitle: "Suno expande para vídeos AI",
      caption: "A ação foi apresentada em California. Fonte: X",
      hashtags: [],
      slides: [
        { lead: "Risco oculto das AI", body: "A ação saiu em California." },
      ],
    });
    expect(out.shortTitle).toBe("Suno expande para vídeos IA");
    expect(out.caption).toContain("Califórnia");
    expect(out.slides![0]!.lead).toBe("Risco oculto das IA");
    expect(out.slides![0]!.body).toContain("Califórnia");
  });
});

describe("languageWarnings (editor)", () => {
  it("diz onde ainda há inglês, em linguagem humana", async () => {
    const { languageWarnings } = await import("@/services/llm/language-repair");
    const w = languageWarnings(leaky());
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("o título");
    expect(w[0]).toContain("a citação do slide 3");
  });

  it("sem inglês, sem aviso", async () => {
    const { languageWarnings } = await import("@/services/llm/language-repair");
    expect(
      languageWarnings({
        shortTitle: "Anthropic adia treino de IA por 6 meses",
        caption: "Fonte: Portal",
        hashtags: [],
        slides: [],
      }),
    ).toEqual([]);
  });
});
