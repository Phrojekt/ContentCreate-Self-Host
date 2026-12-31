import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    memoryEntry: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { prisma } from "@/lib/prisma";
import {
  recallMemory,
  recallPinnedMemory,
  buildRejectedLessonContent,
  deactivateRejectedLessons,
  recordApprovedExample,
  recordRejectedLesson,
  listMemoryEntries,
} from "@/services/memory/memory-store";
import type { EmbeddingProvider } from "@/services/embedding";
import type { DraftDetail } from "@/services/storage/draft-store";

const count = vi.mocked(prisma.memoryEntry.count);
const findMany = vi.mocked(prisma.memoryEntry.findMany);
const queryRaw = vi.mocked(prisma.$queryRaw);
const executeRaw = vi.mocked(prisma.$executeRaw);

function fakeEmbedder(vector: number[] = [0.1, 0.2, 0.3]): EmbeddingProvider & {
  embed: ReturnType<typeof vi.fn>;
} {
  return { id: "fake-embed", embed: vi.fn().mockResolvedValue([vector]) };
}

function detail(): DraftDetail {
  return {
    brandId: "b1",
    draft: {
      id: "d1",
      status: "PENDING",
      shortTitle: "Modelo de IA reduz custo em 40%",
      caption: "Legenda. Fonte: Portal X",
      hashtags: [],
      slides: [{ lead: "O resultado", body: "Um parágrafo qualquer." }],
      newsItemId: "n1",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    source: "Portal X",
    imageUrl: null,
    publishedAt: new Date("2026-07-05T00:00:00Z"),
  };
}

describe("recallMemory (pgvector — DEC-021)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sem candidatos (count 0), devolve [] sem chamar o embedder", async () => {
    count.mockResolvedValue(0);
    const embedder = fakeEmbedder();

    const result = await recallMemory(embedder, "consulta", {
      brandId: "b1",
      kind: "PROCEDURAL",
      topK: 4,
    });

    expect(result).toEqual([]);
    expect(embedder.embed).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("com candidatos, embeda a consulta e devolve o resultado do ranking nativo", async () => {
    count.mockResolvedValue(2);
    const rows = [{ id: "m1", content: "Regra.", category: "data" }];
    queryRaw.mockResolvedValue(rows);
    const embedder = fakeEmbedder();

    const result = await recallMemory(embedder, "consulta", {
      brandId: "b1",
      kind: "PROCEDURAL",
      category: "data",
      topK: 4,
    });

    expect(result).toEqual(rows);
    expect(embedder.embed).toHaveBeenCalledWith(["consulta"]);
    expect(queryRaw).toHaveBeenCalledOnce();
  });

  it("erro no embedder/query nunca lança — devolve [] (fail-safe)", async () => {
    count.mockResolvedValue(1);
    const embedder = fakeEmbedder();
    embedder.embed.mockRejectedValue(new Error("ollama fora do ar"));

    const result = await recallMemory(embedder, "consulta", {
      brandId: "b1",
      kind: "EPISODIC",
      topK: 4,
    });

    expect(result).toEqual([]);
  });

  it("recall EPISODIC filtra pela categoria certa (exemplo-ouro por variante)", async () => {
    count.mockResolvedValue(1);
    const rows = [
      {
        id: "manual-episodic:exemplo-1",
        content: "Carrossel-ouro.",
        category: "breaking",
      },
    ];
    queryRaw.mockResolvedValue(rows);
    const embedder = fakeEmbedder();

    const result = await recallMemory(embedder, "consulta", {
      brandId: "b1",
      kind: "EPISODIC",
      category: "breaking",
      topK: 2,
    });

    expect(result).toEqual(rows);
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ kind: "EPISODIC", brandId: "b1" }),
      }),
    );
  });
});

describe("recordApprovedExample / recordRejectedLesson", () => {
  beforeEach(() => vi.resetAllMocks());

  it("grava um exemplo EPISODIC a partir do rascunho aprovado", async () => {
    const embedder = fakeEmbedder();

    await recordApprovedExample(embedder, detail(), "d1");

    expect(embedder.embed).toHaveBeenCalledOnce();
    expect(embedder.embed.mock.calls[0]![0][0]).toContain("EXEMPLO APROVADO");
    expect(executeRaw).toHaveBeenCalledOnce();
  });

  it("grava uma lição PROCEDURAL a partir do rascunho rejeitado", async () => {
    const embedder = fakeEmbedder();

    await recordRejectedLesson(embedder, detail(), "d1");

    expect(embedder.embed).toHaveBeenCalledOnce();
    expect(embedder.embed.mock.calls[0]![0][0]).toContain("LIÇÃO");
    expect(executeRaw).toHaveBeenCalledOnce();
  });

  it("sem vetor (embedder devolve vazio), não grava nada", async () => {
    const embedder = fakeEmbedder();
    embedder.embed.mockResolvedValue([]);

    await recordApprovedExample(embedder, detail(), "d1");

    expect(executeRaw).not.toHaveBeenCalled();
  });
});

describe("UI-10/UI-11 — lição com motivo e desativação", () => {
  beforeEach(() => vi.resetAllMocks());

  it("a lição inclui o rótulo do motivo e a nota do revisor", () => {
    const text = buildRejectedLessonContent(detail(), "data", {
      reason: "copied",
      note: "frases iguais às da matéria",
    });
    expect(text).toContain("Motivo do descarte: Copiou demais da fonte.");
    expect(text).toContain("Detalhe do revisor: frases iguais às da matéria");
    expect(text).not.toContain("Evite repetir este padrão de tom");
  });

  it("sem motivo mantém a lição genérica da v1", () => {
    const text = buildRejectedLessonContent(detail(), "data");
    expect(text).toContain("Evite repetir este padrão de tom/estrutura");
    expect(text).not.toContain("Motivo do descarte");
  });

  it("recordRejectedLesson embeda o texto com o motivo e só insere se ainda REJECTED", async () => {
    const embedder = fakeEmbedder();
    await recordRejectedLesson(embedder, detail(), "d1", { reason: "tone" });
    expect(embedder.embed.mock.calls[0]![0][0]).toContain("Tom errado");
    expect(executeRaw).toHaveBeenCalledOnce();
    const sql = (executeRaw.mock.calls[0]![0] as unknown as string[]).join("?");
    expect(sql).toMatch(/WHERE EXISTS/);
    expect(sql).toMatch(/'REJECTED'/);
  });

  it("deactivateRejectedLessons faz UPDATE (nunca DELETE) e ignora lista vazia", async () => {
    executeRaw.mockResolvedValue(2 as never);
    expect(await deactivateRejectedLessons([])).toBe(0);
    expect(executeRaw).not.toHaveBeenCalled();

    expect(await deactivateRejectedLessons(["d1"])).toBe(2);
    const sql = (executeRaw.mock.calls[0]![0] as unknown as string[]).join("?");
    expect(sql).toMatch(/UPDATE "MemoryEntry" SET "active" = false/);
    expect(sql).toMatch(/FEEDBACK_REJECTED/);
    expect(sql).not.toMatch(/DELETE/i);
  });
});

describe("recallPinnedMemory e uso (DEC-047)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("busca regras fixas gerais + as da categoria, sem embedder, e conta o uso", async () => {
    findMany.mockResolvedValue([
      { id: "user:1", content: "Regra fixa.", category: null },
    ] as never);
    const rows = await recallPinnedMemory("b1", "data");
    expect(rows.map((r) => r.content)).toEqual(["Regra fixa."]);
    expect(findMany.mock.calls[0]![0]!.where).toEqual({
      brandId: "b1",
      pinned: true,
      active: true,
      OR: [{ category: null }, { category: "data" }],
    });
    const sql = (executeRaw.mock.calls[0]![0] as unknown as string[]).join("?");
    expect(sql).toMatch(/"useCount" = "useCount" \+ 1/);
  });

  it("banco fora do ar → [] (fail-safe)", async () => {
    findMany.mockRejectedValue(new Error("db"));
    expect(await recallPinnedMemory("b1")).toEqual([]);
  });
});

describe("listMemoryEntries", () => {
  beforeEach(() => vi.resetAllMocks());

  it("não traz o vetor nem as excluídas", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([] as never);
    await listMemoryEntries("b1", {
      source: "MANUAL",
      active: true,
      limit: 10,
    });
    const sql = (
      vi.mocked(prisma.$queryRaw).mock.calls[0]![0] as unknown as string[]
    ).join("?");
    expect(sql).not.toMatch(/"embedding",/);
    const where = vi.mocked(prisma.$queryRaw).mock.calls[0]![1] as {
      sql: string;
    };
    expect(where.sql).toMatch(/"deletedAt" IS NULL/);
    expect(where.sql).toMatch(/"brandId" = /);
    expect(sql).toMatch(/ORDER BY "createdAt" DESC/);
  });
});
