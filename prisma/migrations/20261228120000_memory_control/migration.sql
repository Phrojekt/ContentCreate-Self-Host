-- Memória controlável pela interface (DEC-047). Migration ADITIVA, escrita à
-- mão: o Prisma não enxerga o índice HNSW e geraria um DROP INDEX aqui.

-- Regra salva sem o Ollama no ar entra sem vetor; a esteira indexa depois.
ALTER TABLE "MemoryEntry" ALTER COLUMN "embedding" DROP NOT NULL;

ALTER TABLE "MemoryEntry" ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MemoryEntry" ADD COLUMN "editedAt" TIMESTAMP(3);
ALTER TABLE "MemoryEntry" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "MemoryEntry" ADD COLUMN "lastUsedAt" TIMESTAMP(3);
ALTER TABLE "MemoryEntry" ADD COLUMN "useCount" INTEGER NOT NULL DEFAULT 0;
