import { randomUUID } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { EmbeddingProvider } from "@/services/embedding";
import { selectVariant } from "@/services/rendering/theme-selector";
import { MEMORY_PINNED_MAX } from "@/lib/memory-rules";
import { rejectionLabel, type RejectionReason } from "@/constants/rejection";
import type { DraftDetail } from "@/services/storage/draft-store";

/** Entrada de memória já pronta para injeção no prompt (`NewsItem.learnedGuidance`). */
export interface RecalledMemory {
  id: string;
  content: string;
  category: string | null;
}

/**
 * `embedding` é `vector(768)` nativo do pgvector (DEC-021) — o driver Postgres
 * do Prisma não tem um tipo JS para `vector`, então lê/escreve sempre via SQL
 * puro (`$queryRaw`/`$executeRaw`), passando um literal de texto `[0.1,0.2,...]`
 * com cast `::vector` (forma documentada pelo pgvector para drivers sem
 * suporte nativo ao tipo).
 */
export function toVectorLiteral(vector: number[]): string {
  return `[${vector.join(",")}]`;
}

/**
 * Recupera as `topK` entradas de memória mais relevantes para `queryText`
 * (DEC-020), usando a busca por similaridade nativa do pgvector (`<=>` —
 * distância de cosseno, DEC-021). Filtra por `kind` e, quando informada, por
 * `category` OU entradas genéricas (`category: null`) — uma regra de "data"
 * nunca aparece pra "business", mas uma regra sem categoria vale pra qualquer
 * post. Só da marca pedida: o MATERIALIZED separa as entradas dela ANTES de
 * ordenar, porque o índice HNSW filtra depois de escolher os vizinhos e devolveria
 * de menos quando as mais parecidas são de outra marca (DEC-048).
 *
 * Fail-safe: qualquer erro (embedder indisponível, etc.) devolve `[]` e loga
 * — a ausência de memória nunca derruba a geração (mesma filosofia da dedup
 * semântica em `pipeline.ts`).
 */
export async function recallMemory(
  embedder: EmbeddingProvider,
  queryText: string,
  opts: {
    brandId: string;
    kind: "PROCEDURAL" | "EPISODIC";
    category?: string;
    topK: number;
  },
): Promise<RecalledMemory[]> {
  try {
    // Poupa a chamada de embedding quando não há nenhum candidato do kind/
    // categoria pedidos (colunas typed — sem tocar em `embedding`).
    const candidateCount = await prisma.memoryEntry.count({
      where: {
        brandId: opts.brandId,
        kind: opts.kind,
        active: true,
        pinned: false,
        ...(opts.category
          ? { OR: [{ category: opts.category }, { category: null }] }
          : {}),
      },
    });
    if (candidateCount === 0) return [];

    const [queryVector] = await embedder.embed([queryText]);
    if (!queryVector) return [];

    const categoryFilter = opts.category
      ? Prisma.sql`AND ("category" = ${opts.category} OR "category" IS NULL)`
      : Prisma.empty;

    const rows = await prisma.$queryRaw<RecalledMemory[]>`
      WITH "own" AS MATERIALIZED (
        SELECT "id", "content", "category", "embedding"
        FROM "MemoryEntry"
        WHERE "brandId" = ${opts.brandId}
          AND "kind" = ${opts.kind}::"MemoryKind" AND "active" = true AND "pinned" = false
          AND "embedding" IS NOT NULL ${categoryFilter}
      )
      SELECT "id", "content", "category" FROM "own"
      ORDER BY "embedding" <=> ${toVectorLiteral(queryVector)}::vector
      LIMIT ${opts.topK}
    `;
    await markMemoryUsed(rows.map((r) => r.id));
    return rows;
  } catch (err) {
    logger.warn(
      { err },
      "Recall de memória falhou — seguindo sem contexto (fail-safe)",
    );
    return [];
  }
}

/**
 * Regras marcadas como "sempre usar" (DEC-047): entram em toda geração, sem
 * similaridade nem embedding — funcionam mesmo com o Ollama fora do ar. Regra
 * com categoria só vale para a categoria dela. Fail-safe como `recallMemory`.
 */
export async function recallPinnedMemory(
  brandId: string,
  category?: string,
): Promise<RecalledMemory[]> {
  try {
    const rows = await prisma.memoryEntry.findMany({
      where: {
        brandId,
        pinned: true,
        active: true,
        OR: [{ category: null }, ...(category ? [{ category }] : [])],
      },
      select: { id: true, content: true, category: true },
      orderBy: { createdAt: "asc" },
      take: MEMORY_PINNED_MAX,
    });
    await markMemoryUsed(rows.map((r) => r.id));
    return rows;
  } catch (err) {
    logger.warn({ err }, "Leitura das regras fixas falhou (fail-safe)");
    return [];
  }
}

/** Conta o uso (a limpeza automática poupa o que é consultado). Best-effort. */
async function markMemoryUsed(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    await prisma.$executeRaw`
      UPDATE "MemoryEntry" SET "useCount" = "useCount" + 1, "lastUsedAt" = now()
      WHERE "id" IN (${Prisma.join(ids)})
    `;
  } catch (err) {
    logger.warn({ err }, "Falha ao registrar uso da memória (best-effort)");
  }
}

/** Texto compacto do rascunho, usado como conteúdo do exemplo/lição de memória. */
function summarizeDraftForMemory(detail: DraftDetail): string {
  const slidesText = detail.draft.slides
    .map(
      (s, i) =>
        `slide ${i + 1} [${s.slideType ?? "context"}]: ${s.eyebrow ?? ""} — lead="${s.lead}" body="${s.body}"`,
    )
    .join("\n");
  return `shortTitle: "${detail.draft.shortTitle}"\n${slidesText}\ncaption: "${detail.draft.caption}"`.slice(
    0,
    2000,
  );
}

/**
 * Grava um exemplo `EPISODIC` a partir de um rascunho APROVADO (DEC-020) —
 * few-shot do que funcionou, recuperável em gerações futuras da mesma
 * categoria. Best-effort: chamador nunca deve deixar isso bloquear a aprovação.
 *
 * Roda em segundo plano (depois da resposta à UI): o INSERT só acontece se o
 * rascunho ainda estiver APPROVED/PUBLISHED quando o embedding terminar.
 */
export async function recordApprovedExample(
  embedder: EmbeddingProvider,
  detail: DraftDetail,
  draftId: string,
  /** Categoria já classificada com as categorias configuradas (DEC-028). */
  categoryOverride?: string,
): Promise<void> {
  const category =
    categoryOverride ??
    selectVariant(detail.draft.shortTitle, detail.draft.caption);
  const content = `[EXEMPLO APROVADO — categoria: ${category}]\n${summarizeDraftForMemory(detail)}`;
  const [vector] = await embedder.embed([content]);
  if (!vector) return;

  await prisma.$executeRaw`
    INSERT INTO "MemoryEntry" ("id", "kind", "source", "content", "embedding", "category", "draftId", "active", "createdAt", "updatedAt", "brandId")
    SELECT ${randomUUID()}, 'EPISODIC', 'FEEDBACK_APPROVED', ${content}, ${toVectorLiteral(vector)}::vector, ${category}, ${draftId}, true, now(), now(), ${detail.brandId}
    WHERE EXISTS (SELECT 1 FROM "Draft" WHERE "id" = ${draftId} AND "status" IN ('APPROVED', 'PUBLISHED'))
  `;
}

/** Motivo estruturado do descarte (UI-10). */
export interface RejectionInput {
  /** Código de `REJECTION_REASONS`. */
  reason?: RejectionReason | null;
  note?: string | null;
}

/**
 * Texto da lição de descarte. Com motivo/nota (UI-10), a lição diz POR QUE o
 * humano descartou; sem eles (rascunhos antigos/API sem motivo), cai na lição
 * genérica da v1. Função pura (exportada para teste).
 */
export function buildRejectedLessonContent(
  detail: DraftDetail,
  category: string,
  rejection: RejectionInput = {},
): string {
  const label = rejectionLabel(rejection.reason);
  const note = rejection.note?.trim();
  const why = [
    label ? `Motivo do descarte: ${label}.` : null,
    note ? `Detalhe do revisor: ${note}` : null,
  ].filter(Boolean);
  const guidance =
    why.length > 0
      ? `${why.join("\n")}\nEvite repetir esse problema em notícias semelhantes.`
      : "Evite repetir este padrão de tom/estrutura para notícias semelhantes.";
  return `[LIÇÃO — rascunho rejeitado, categoria: ${category}]\n${summarizeDraftForMemory(detail)}\n${guidance}`;
}

/**
 * Grava uma lição `PROCEDURAL` a partir de um rascunho REJEITADO (DEC-020),
 * com o motivo/nota escolhidos na UI (UI-10). Best-effort, mesma filosofia
 * acima. O INSERT só acontece se o rascunho ainda estiver REJECTED quando o
 * embedding terminar — um "Desfazer" imediato (UI-11) não deixa lição órfã.
 */
export async function recordRejectedLesson(
  embedder: EmbeddingProvider,
  detail: DraftDetail,
  draftId: string,
  rejection: RejectionInput = {},
  /** Categoria já classificada com as categorias configuradas (DEC-028). */
  categoryOverride?: string,
): Promise<void> {
  const category =
    categoryOverride ??
    selectVariant(detail.draft.shortTitle, detail.draft.caption);
  const content = buildRejectedLessonContent(detail, category, rejection);
  const [vector] = await embedder.embed([content]);
  if (!vector) return;

  await prisma.$executeRaw`
    INSERT INTO "MemoryEntry" ("id", "kind", "source", "content", "embedding", "category", "draftId", "active", "createdAt", "updatedAt", "brandId")
    SELECT ${randomUUID()}, 'PROCEDURAL', 'FEEDBACK_REJECTED', ${content}, ${toVectorLiteral(vector)}::vector, ${category}, ${draftId}, true, now(), now(), ${detail.brandId}
    WHERE EXISTS (SELECT 1 FROM "Draft" WHERE "id" = ${draftId} AND "status" = 'REJECTED')
  `;
}

/**
 * Desativa (nunca apaga — DEC-020) as lições de descarte de um rascunho.
 * Usada ao restaurar um descartado (UI-11): a lição não vale mais.
 */
export async function deactivateRejectedLessons(
  draftIds: string[],
): Promise<number> {
  if (draftIds.length === 0) return 0;
  return prisma.$executeRaw`
    UPDATE "MemoryEntry" SET "active" = false, "updatedAt" = now()
    WHERE "draftId" IN (${Prisma.join(draftIds)}) AND "source" = 'FEEDBACK_REJECTED' AND "active" = true
  `;
}

/**
 * Desativa (nunca apaga — DEC-020) os exemplos-ouro de aprovação de um
 * rascunho. Usada ao devolver um aprovado à revisão (UI-35): o exemplo não
 * vale mais até uma nova aprovação gravar outro.
 */
export async function deactivateApprovedLessons(
  draftIds: string[],
): Promise<number> {
  if (draftIds.length === 0) return 0;
  return prisma.$executeRaw`
    UPDATE "MemoryEntry" SET "active" = false, "updatedAt" = now()
    WHERE "draftId" IN (${Prisma.join(draftIds)}) AND "source" = 'FEEDBACK_APPROVED' AND "active" = true
  `;
}

/** Entrada de memória para a UI (sem a coluna `embedding`). */
export interface MemoryListItem {
  id: string;
  kind: "PROCEDURAL" | "EPISODIC";
  source: "MANUAL" | "FEEDBACK_APPROVED" | "FEEDBACK_REJECTED";
  content: string;
  category: string | null;
  active: boolean;
  draftId: string | null;
  pinned: boolean;
  editedAt: Date | null;
  lastUsedAt: Date | null;
  useCount: number;
  /** Já tem vetor (entra na busca por semelhança). */
  indexed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemoryListFilter {
  source?: MemoryListItem["source"];
  /** Só feedback (aprovações + descartes). */
  feedbackOnly?: boolean;
  active?: boolean;
  since?: Date;
  limit?: number;
}

/**
 * Lista entradas de memória (UI-22/UI-24) por SQL puro, SEM a coluna
 * `embedding` (vector — pesada e inútil para a tela). Mais recentes primeiro.
 */
export async function listMemoryEntries(
  brandId: string,
  filter: MemoryListFilter = {},
): Promise<MemoryListItem[]> {
  const conds: Prisma.Sql[] = [
    Prisma.sql`"brandId" = ${brandId}`,
    Prisma.sql`"deletedAt" IS NULL`,
  ];
  if (filter.source) conds.push(Prisma.sql`"source"::text = ${filter.source}`);
  if (filter.feedbackOnly)
    conds.push(
      Prisma.sql`"source"::text IN ('FEEDBACK_APPROVED', 'FEEDBACK_REJECTED')`,
    );
  if (filter.active !== undefined)
    conds.push(Prisma.sql`"active" = ${filter.active}`);
  if (filter.since) conds.push(Prisma.sql`"createdAt" >= ${filter.since}`);
  const limit = Math.min(Math.max(filter.limit ?? 200, 1), 500);
  return prisma.$queryRaw<MemoryListItem[]>`
    SELECT "id", "kind"::text AS "kind", "source"::text AS "source", "content", "category", "active", "draftId",
      "pinned", "editedAt", "lastUsedAt", "useCount", ("embedding" IS NOT NULL) AS "indexed", "createdAt", "updatedAt"
    FROM "MemoryEntry"
    WHERE ${Prisma.join(conds, " AND ")}
    ORDER BY "createdAt" DESC
    LIMIT ${limit}
  `;
}
