// Controle manual da Memória (DEC-047): o dono cria, edita, fixa, desliga e
// exclui regras e exemplos pela interface. `config/` é só o ponto de partida
// (padrão de fábrica) e nunca sobrescreve o que foi mexido na tela.
import { randomUUID } from "node:crypto";

import { episodicSeed } from "@config/episodic-seed";
import { proceduralMemory } from "@config/procedural-memory";
import { DEFAULT_BRAND_ID } from "@/lib/brand";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  factoryExampleId,
  factoryRuleId,
  isFactoryMemory,
  MEMORY_PINNED_MAX,
  memoryShapeError,
  type MemoryCreate,
  type MemoryPatch,
} from "@/lib/memory-rules";
import { prisma } from "@/lib/prisma";
import type { EmbeddingProvider } from "@/services/embedding";
import { toVectorLiteral } from "./memory-store";

type Kind = "PROCEDURAL" | "EPISODIC";

interface FactoryEntry {
  id: string;
  brandId: string;
  kind: Kind;
  content: string;
  category: string | null;
}

/**
 * O que `config/` oferece a esta marca. Os exemplos e as regras com categoria
 * são do nicho da marca de fábrica; as outras recebem só as regras gerais
 * (DEC-048).
 */
function factoryEntries(brandId: string): FactoryEntry[] {
  const all = [
    ...proceduralMemory.map((s) => ({
      id: factoryRuleId(brandId, s.id),
      brandId,
      kind: "PROCEDURAL" as const,
      content: s.content,
      category: s.category ?? null,
    })),
    ...episodicSeed.map((s) => ({
      id: factoryExampleId(brandId, s.id),
      brandId,
      kind: "EPISODIC" as const,
      content: `[SITUAÇÃO: ${s.situation}]\n${s.example}`,
      category: s.category ?? null,
    })),
  ];
  return brandId === DEFAULT_BRAND_ID
    ? all
    : all.filter((e) => e.kind === "PROCEDURAL" && e.category === null);
}

/**
 * Leva `config/` ao banco (idempotente). Só cria o que falta e atualiza o que
 * ninguém mexeu: entrada editada ou excluída na interface fica como está, e
 * `active`/`pinned` nunca são tocados (DEC-025 item 4). Não calcula vetores —
 * isso é de `embedPendingMemory`, para a tela funcionar sem o Ollama.
 */
export async function syncFactoryMemory(brandId: string): Promise<void> {
  const entries = factoryEntries(brandId);
  const existing = new Map(
    (
      await prisma.memoryEntry.findMany({
        where: { id: { in: entries.map((e) => e.id) } },
        select: {
          id: true,
          content: true,
          category: true,
          editedAt: true,
          deletedAt: true,
        },
      })
    ).map((r) => [r.id, r]),
  );

  const missing = entries.filter((e) => !existing.has(e.id));
  if (missing.length > 0) {
    await prisma.memoryEntry.createMany({
      data: missing.map((e) => ({ ...e, source: "MANUAL" as const })),
      skipDuplicates: true,
    });
  }

  for (const e of entries) {
    const row = existing.get(e.id);
    if (!row || row.editedAt || row.deletedAt) continue;
    if (row.content === e.content && row.category === e.category) continue;
    await prisma.$executeRaw`
      UPDATE "MemoryEntry"
      SET "content" = ${e.content}, "category" = ${e.category}, "embedding" = NULL, "updatedAt" = now()
      WHERE "id" = ${e.id} AND "editedAt" IS NULL AND "deletedAt" IS NULL
    `;
  }
}

const EMBED_BATCH = 16;

/**
 * Indexa (gera o vetor de) tudo que ainda não tem. Lança se o embedder falhar —
 * quem chama decide; o que faltou é retomado na próxima vez.
 */
export async function embedPendingMemory(
  embedder: EmbeddingProvider,
): Promise<number> {
  const rows = await prisma.$queryRaw<{ id: string; content: string }[]>`
    SELECT "id", "content" FROM "MemoryEntry"
    WHERE "embedding" IS NULL AND "deletedAt" IS NULL
    ORDER BY "createdAt" LIMIT 500
  `;
  let done = 0;
  for (let i = 0; i < rows.length; i += EMBED_BATCH) {
    const batch = rows.slice(i, i + EMBED_BATCH);
    const vectors = await embedder.embed(batch.map((r) => r.content));
    for (const [j, row] of batch.entries()) {
      const vector = vectors[j];
      if (!vector) continue;
      // Se o texto mudou enquanto o vetor era calculado, ele já não serve.
      done += await prisma.$executeRaw`
        UPDATE "MemoryEntry" SET "embedding" = ${toVectorLiteral(vector)}::vector
        WHERE "id" = ${row.id} AND "content" = ${row.content}
      `;
    }
  }
  return done;
}

async function assertPinSlot(
  brandId: string,
  exceptId?: string,
): Promise<void> {
  const pinned = await prisma.memoryEntry.count({
    where: {
      brandId,
      pinned: true,
      active: true,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
  });
  if (pinned >= MEMORY_PINNED_MAX) {
    throw new AppError(
      `Já há ${MEMORY_PINNED_MAX} regras “sempre usar”. Solte uma antes de fixar outra.`,
      409,
      "MEMORY_PIN_LIMIT",
    );
  }
}

function assertShape(e: Parameters<typeof memoryShapeError>[0]): void {
  const problem = memoryShapeError(e);
  if (problem) throw new AppError(problem, 400, "MEMORY_INVALID");
}

const notFound = () =>
  new AppError("Entrada de memória não encontrada.", 404, "MEMORY_NOT_FOUND");

/** Cria uma regra ou exemplo do dono na marca. Devolve o id. */
export async function createMemoryEntry(
  brandId: string,
  input: MemoryCreate,
): Promise<string> {
  assertShape(input);
  if (input.pinned) await assertPinSlot(brandId);
  const id = `user:${randomUUID()}`;
  await prisma.memoryEntry.create({
    data: { id, brandId, source: "MANUAL", ...input, editedAt: new Date() },
  });
  return id;
}

/** Muda texto, categoria, "sempre usar" ou liga/desliga. */
export async function updateMemoryEntry(
  id: string,
  patch: MemoryPatch,
): Promise<{ contentChanged: boolean }> {
  const row = await prisma.memoryEntry.findUnique({
    where: { id },
    select: {
      brandId: true,
      kind: true,
      content: true,
      category: true,
      pinned: true,
      active: true,
      deletedAt: true,
    },
  });
  if (!row || row.deletedAt) throw notFound();

  const next = {
    kind: row.kind,
    content: patch.content ?? row.content,
    category: patch.category === undefined ? row.category : patch.category,
    pinned: patch.pinned ?? row.pinned,
    active: patch.active ?? row.active,
  };
  assertShape(next);
  if (next.pinned && next.active && !(row.pinned && row.active)) {
    await assertPinSlot(row.brandId, id);
  }

  const contentChanged = next.content !== row.content;
  const edited = contentChanged || next.category !== row.category;
  await prisma.$executeRaw`
    UPDATE "MemoryEntry"
    SET "content" = ${next.content},
        "category" = ${next.category},
        "pinned" = ${next.pinned},
        "active" = ${next.active},
        "embedding" = CASE WHEN ${contentChanged}::boolean THEN NULL ELSE "embedding" END,
        "editedAt" = CASE WHEN ${edited}::boolean THEN now() ELSE "editedAt" END,
        "updatedAt" = now()
    WHERE "id" = ${id}
  `;
  return { contentChanged };
}

/**
 * Exclui a pedido do dono. Entrada de fábrica vira lápide (senão o sync a
 * recriaria) e volta com "Restaurar"; o resto sai do banco de vez.
 */
export async function deleteMemoryEntry(id: string): Promise<void> {
  const { count } = isFactoryMemory(id)
    ? await prisma.memoryEntry.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date(), active: false, pinned: false },
      })
    : await prisma.memoryEntry.deleteMany({ where: { id } });
  if (count === 0) throw notFound();
}

const factoryIds = (brandId: string, kind?: Kind) =>
  factoryEntries(brandId)
    .filter((e) => !kind || e.kind === kind)
    .map((e) => e.id);

/** Liga/desliga de uma vez as regras e/ou exemplos que vêm de `config/`. */
export async function setFactoryActive(
  brandId: string,
  active: boolean,
  kind?: Kind,
): Promise<number> {
  const { count } = await prisma.memoryEntry.updateMany({
    where: {
      id: { in: factoryIds(brandId, kind) },
      deletedAt: null,
      active: !active,
    },
    // Desligar também solta as fixas: religar não pode estourar o limite.
    data: active ? { active } : { active, pinned: false },
  });
  return count;
}

/** Volta as entradas de fábrica ao texto de `config/`, ligadas e sem edições. */
export async function restoreFactoryMemory(brandId: string): Promise<void> {
  await prisma.memoryEntry.updateMany({
    where: { id: { in: factoryIds(brandId) } },
    data: { active: true, pinned: false, editedAt: null, deletedAt: null },
  });
  await syncFactoryMemory(brandId);
}

export interface MemoryCleanupPolicy {
  autoCleanup: boolean;
  /** Dias sem uso até desligar. */
  maxIdleDays: number;
  /** Teto de lições/exemplos aprendidos ligados ao mesmo tempo. */
  maxLearned: number;
}

/**
 * Limpeza automática: DESLIGA (nunca apaga) o aprendizado por feedback parado
 * há muito tempo ou acima do teto, dos menos para os mais recentes. O que o
 * dono escreveu, editou ou fixou fica de fora; religar conta como uso.
 */
export async function cleanupLearnedMemory(
  brandId: string,
  now: Date,
  policy: MemoryCleanupPolicy,
): Promise<number> {
  if (!policy.autoCleanup) return 0;
  const cutoff = new Date(now.getTime() - policy.maxIdleDays * 86_400_000);
  const n = await prisma.$executeRaw`
    UPDATE "MemoryEntry" SET "active" = false
    WHERE "id" IN (
      SELECT "id" FROM (
        SELECT "id", "touched", ROW_NUMBER() OVER (ORDER BY "touched" DESC, "id") AS "pos"
        FROM (
          SELECT "id", GREATEST("createdAt", "updatedAt", COALESCE("lastUsedAt", "createdAt")) AS "touched"
          FROM "MemoryEntry"
          WHERE "brandId" = ${brandId}
            AND "source" IN ('FEEDBACK_APPROVED', 'FEEDBACK_REJECTED')
            AND "active" AND NOT "pinned" AND "editedAt" IS NULL
        ) AS learned
      ) AS ranked
      WHERE "touched" < ${cutoff} OR "pos" > ${policy.maxLearned}
    )
  `;
  if (n > 0) logger.info({ count: n }, "Memória: aprendizado antigo desligado");
  return n;
}
