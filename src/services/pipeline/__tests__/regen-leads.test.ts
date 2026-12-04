import { describe, expect, it, vi } from "vitest";
import type { LlmOutput, LlmProvider } from "@/services/llm/llm-provider";
import {
  badLeadCount,
  regenerateLongLeadDrafts,
  type LeadRegenTarget,
} from "@/services/pipeline/regen-leads";
import { leadProblem } from "@/services/llm/quality-scorer";
import type { NewsItem, SlideContent } from "@/types";

const ITEM: NewsItem = {
  title: "Nvidia RTX 5080 testada",
  summary: "Teste da placa",
  url: "https://x.com/a",
  canonicalUrl: "https://x.com/a",
  source: "Fonte",
  publishedAt: new Date("2026-12-01"),
};

const slide = (lead: string): SlideContent => ({ lead, body: "texto" });
const LONG =
  "A Nvidia decidiu pausar a produção do chip destinado ao mercado chinês";

function target(over: Partial<LeadRegenTarget> = {}): LeadRegenTarget {
  return {
    draftId: "d1",
    title: "RTX 5080",
    edited: false,
    slides: [slide(LONG), slide("Na prática")],
    qualityScore: 80,
    item: ITEM,
    ...over,
  };
}

function llmReturning(slides: SlideContent[]): LlmProvider {
  return {
    id: "fake",
    summarize: async () =>
      ({
        shortTitle: "t",
        caption: "c",
        hashtags: [],
        slides,
        quality: { total: 91, breakdown: {}, violations: [], attempts: 2 },
      }) as unknown as LlmOutput,
  } as LlmProvider;
}

describe("leadProblem", () => {
  it("classifica longo, curto demais e ok", () => {
    expect(leadProblem(LONG)).toBe("long");
    expect(leadProblem("NVIDIA")).toBe("short");
    expect(leadProblem("Na prática")).toBeNull();
    expect(leadProblem("")).toBeNull();
  });
});

describe("regenerateLongLeadDrafts", () => {
  it("simulação não gera nem grava nada", async () => {
    const replace = vi.fn();
    const summary = await regenerateLongLeadDrafts({
      apply: false,
      targets: async () => [target()],
      enrich: async (i) => i,
      llm: llmReturning([]),
      replace,
    });
    expect(summary).toMatchObject({ needed: 1, replaced: 0 });
    expect(replace).not.toHaveBeenCalled();
  });

  it("troca o rascunho quando a nova geração tem menos leads ruins", async () => {
    const replace = vi.fn(async () => true);
    const summary = await regenerateLongLeadDrafts({
      apply: true,
      targets: async () => [target()],
      enrich: async (i) => i,
      llm: llmReturning([slide("Chip pausado"), slide("Na prática")]),
      replace,
    });
    expect(summary.replaced).toBe(1);
    expect(replace).toHaveBeenCalledWith("d1", expect.anything());
  });

  it("mantém o antigo se a nova geração não melhorou", async () => {
    const replace = vi.fn(async () => true);
    const summary = await regenerateLongLeadDrafts({
      apply: true,
      targets: async () => [target()],
      enrich: async (i) => i,
      llm: llmReturning([slide(LONG), slide("Na prática")]),
      replace,
    });
    expect(summary.keptOld).toBe(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("nunca regera rascunho editado por uma pessoa nem os que já estão ok", async () => {
    const summary = await regenerateLongLeadDrafts({
      apply: true,
      targets: async () => [
        target({ edited: true }),
        target({ draftId: "d2", slides: [slide("Na prática")] }),
      ],
      enrich: async (i) => i,
      llm: llmReturning([]),
      replace: vi.fn(),
    });
    expect(summary).toMatchObject({ inspected: 2, needed: 0, replaced: 0 });
  });

  it("falha numa geração não derruba as demais", async () => {
    const llm = llmReturning([]);
    llm.summarize = vi.fn().mockRejectedValue(new Error("ollama fora"));
    const summary = await regenerateLongLeadDrafts({
      apply: true,
      targets: async () => [target()],
      enrich: async (i) => i,
      llm,
      replace: vi.fn(),
    });
    expect(summary.failed).toBe(1);
  });

  it("badLeadCount conta só os slides fora do padrão", () => {
    expect(
      badLeadCount([slide(LONG), slide("NVIDIA"), slide("Na prática")]),
    ).toBe(2);
  });
});
