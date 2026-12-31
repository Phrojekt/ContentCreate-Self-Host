import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    memoryEntry: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));
vi.mock("@config/procedural-memory", () => ({
  proceduralMemory: [
    { id: "r1", content: "Regra número um.", category: "data" },
    { id: "r2", content: "Regra número dois." },
  ],
}));
vi.mock("@config/episodic-seed", () => ({
  episodicSeed: [{ id: "e1", situation: "Situação.", example: "Exemplo." }],
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { prisma } from "@/lib/prisma";
import {
  cleanupLearnedMemory,
  createMemoryEntry,
  deleteMemoryEntry,
  embedPendingMemory,
  setFactoryActive,
  syncFactoryMemory,
  updateMemoryEntry,
} from "@/services/memory/memory-control";

const db = vi.mocked(prisma.memoryEntry);
const executeRaw = vi.mocked(prisma.$executeRaw);
const queryRaw = vi.mocked(prisma.$queryRaw);
const row = (over: object) => ({
  id: "manual:r1",
  brandId: "default",
  kind: "PROCEDURAL",
  content: "Regra número um.",
  category: "data",
  pinned: false,
  active: true,
  editedAt: null,
  deletedAt: null,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  executeRaw.mockResolvedValue(1 as never);
  db.count.mockResolvedValue(0);
});

describe("syncFactoryMemory", () => {
  it("cria só o que falta", async () => {
    db.findMany.mockResolvedValue([row({})] as never);
    await syncFactoryMemory("default");
    const { data } = db.createMany.mock.calls[0]![0]! as unknown as {
      data: { id: string }[];
    };
    expect(data.map((d) => d.id)).toEqual(["manual:r2", "manual-episodic:e1"]);
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it("marca nova recebe só as regras gerais, com id próprio (DEC-048)", async () => {
    db.findMany.mockResolvedValue([]);
    await syncFactoryMemory("b1");
    const { data } = db.createMany.mock.calls[0]![0]! as unknown as {
      data: { id: string; brandId: string }[];
    };
    expect(data).toEqual([
      expect.objectContaining({ id: "manual:b1:r2", brandId: "b1" }),
    ]);
  });

  it("texto novo em config/ atualiza a entrada intocada, sem mexer em active/pinned", async () => {
    db.findMany.mockResolvedValue([row({ content: "versão antiga" })] as never);
    await syncFactoryMemory("default");
    expect(executeRaw).toHaveBeenCalledOnce();
    const sql = (executeRaw.mock.calls[0]![0] as unknown as string[]).join("?");
    expect(sql).not.toMatch(/"active"|"pinned"/);
  });

  it("não sobrescreve o que o dono editou nem recria o que excluiu", async () => {
    db.findMany.mockResolvedValue([
      row({ content: "do meu jeito", editedAt: new Date() }),
      row({ id: "manual:r2", content: "x", deletedAt: new Date() }),
      row({
        id: "manual-episodic:e1",
        content: "[SITUAÇÃO: Situação.]\nExemplo.",
        category: null,
      }),
    ] as never);
    await syncFactoryMemory("default");
    expect(executeRaw).not.toHaveBeenCalled();
    expect(db.createMany).not.toHaveBeenCalled();
  });
});

describe("embedPendingMemory", () => {
  it("grava o vetor de cada pendente em lote", async () => {
    queryRaw.mockResolvedValue([
      { id: "a", content: "A" },
      { id: "b", content: "B" },
    ] as never);
    const embed = vi.fn().mockResolvedValue([[0.1], [0.2]]);
    expect(await embedPendingMemory({ id: "f", embed })).toBe(2);
    expect(embed).toHaveBeenCalledOnce();
    expect(executeRaw).toHaveBeenCalledTimes(2);
  });

  it("sem pendentes não chama o embedder", async () => {
    queryRaw.mockResolvedValue([] as never);
    const embed = vi.fn();
    expect(await embedPendingMemory({ id: "f", embed })).toBe(0);
    expect(embed).not.toHaveBeenCalled();
  });
});

describe("criar, editar e excluir", () => {
  const rule = {
    kind: "PROCEDURAL" as const,
    content: "Uma regra minha.",
    category: null,
    pinned: true,
  };

  it("cria como entrada do dono, fora do alcance do sync", async () => {
    const id = await createMemoryEntry("default", rule);
    expect(id).toMatch(/^user:/);
    expect(db.create.mock.calls[0]![0].data).toMatchObject({
      id,
      brandId: "default",
      source: "MANUAL",
      editedAt: expect.any(Date) as Date,
    });
  });

  it("respeita o teto de fixas e recusa exemplo fixo ou regra fixa longa", async () => {
    db.count.mockResolvedValue(8);
    await expect(createMemoryEntry("default", rule)).rejects.toMatchObject({
      code: "MEMORY_PIN_LIMIT",
    });
    db.count.mockResolvedValue(0);
    for (const bad of [
      { ...rule, kind: "EPISODIC" as const },
      { ...rule, content: "x".repeat(1001) },
    ]) {
      await expect(createMemoryEntry("default", bad)).rejects.toMatchObject({
        code: "MEMORY_INVALID",
      });
    }
    expect(db.create).not.toHaveBeenCalled();
  });

  it("religar uma regra fixa também passa pelo teto", async () => {
    db.findUnique.mockResolvedValue(
      row({ pinned: true, active: false }) as never,
    );
    db.count.mockResolvedValue(8);
    await expect(
      updateMemoryEntry("manual:r1", { active: true }),
    ).rejects.toMatchObject({ code: "MEMORY_PIN_LIMIT" });
    // O teto é da marca da entrada, não da instalação.
    expect(db.count.mock.calls[0]![0]!.where).toMatchObject({
      brandId: "default",
    });
  });

  it("informa se o texto mudou; excluída ou inexistente → 404", async () => {
    db.findUnique.mockResolvedValue(row({}) as never);
    expect(await updateMemoryEntry("manual:r1", { active: false })).toEqual({
      contentChanged: false,
    });
    expect(
      await updateMemoryEntry("manual:r1", { content: "Outro texto." }),
    ).toEqual({ contentChanged: true });
    db.findUnique.mockResolvedValue(row({ deletedAt: new Date() }) as never);
    await expect(
      updateMemoryEntry("manual:r1", { active: true }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("fábrica vira lápide; o resto sai do banco", async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    await deleteMemoryEntry("manual:r1");
    expect(db.deleteMany).not.toHaveBeenCalled();
    db.deleteMany.mockResolvedValue({ count: 0 });
    await expect(deleteMemoryEntry("user:x")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("desliga só os exemplos de fábrica", async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    await setFactoryActive("default", false, "EPISODIC");
    expect(db.updateMany.mock.calls[0]![0].where).toMatchObject({
      id: { in: ["manual-episodic:e1"] },
    });
  });
});

describe("cleanupLearnedMemory", () => {
  it("desligada não toca no banco; ligada só desativa", async () => {
    const policy = { autoCleanup: false, maxIdleDays: 180, maxLearned: 200 };
    expect(await cleanupLearnedMemory("default", new Date(), policy)).toBe(0);
    expect(executeRaw).not.toHaveBeenCalled();
    executeRaw.mockResolvedValue(3 as never);
    expect(
      await cleanupLearnedMemory("default", new Date(), {
        ...policy,
        autoCleanup: true,
      }),
    ).toBe(3);
    const sql = (executeRaw.mock.calls[0]![0] as unknown as string[]).join("?");
    expect(sql).toMatch(/SET "active" = false/);
    expect(sql).not.toMatch(/DELETE/i);
  });
});
