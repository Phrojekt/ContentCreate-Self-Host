-- Multi-marca (DEC-048). Escrita à mão: o Prisma não enxerga o índice HNSW de
-- "MemoryEntry" e geraria um DROP INDEX aqui. Tudo que já existe passa a ser da
-- marca "default"; nenhuma linha é apagada.

CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),
    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);
INSERT INTO "Brand" ("id") VALUES ('default');

-- O DEFAULT só preenche as linhas existentes. Depois sai: o código tem de dizer
-- a marca em toda gravação.
ALTER TABLE "NewsItem" ADD COLUMN "brandId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "Draft" ADD COLUMN "brandId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "PipelineRun" ADD COLUMN "brandId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "ProcessedUrl" ADD COLUMN "brandId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "MemoryEntry" ADD COLUMN "brandId" TEXT NOT NULL DEFAULT 'default';
ALTER TABLE "NewsItem" ALTER COLUMN "brandId" DROP DEFAULT;
ALTER TABLE "Draft" ALTER COLUMN "brandId" DROP DEFAULT;
ALTER TABLE "PipelineRun" ALTER COLUMN "brandId" DROP DEFAULT;
ALTER TABLE "ProcessedUrl" ALTER COLUMN "brandId" DROP DEFAULT;
ALTER TABLE "MemoryEntry" ALTER COLUMN "brandId" DROP DEFAULT;

-- O id de "AppSettings" já é "default": vira o id da marca, sem mover dados.
ALTER TABLE "AppSettings" ALTER COLUMN "id" DROP DEFAULT;

-- A mesma notícia pode existir em marcas diferentes.
DROP INDEX "NewsItem_canonicalUrl_key";
CREATE UNIQUE INDEX "NewsItem_brandId_canonicalUrl_key" ON "NewsItem"("brandId", "canonicalUrl");
ALTER TABLE "ProcessedUrl" DROP CONSTRAINT "ProcessedUrl_pkey";
ALTER TABLE "ProcessedUrl" ADD CONSTRAINT "ProcessedUrl_pkey" PRIMARY KEY ("brandId", "canonicalUrl");

DROP INDEX "PipelineRun_startedAt_idx";
CREATE INDEX "PipelineRun_brandId_startedAt_idx" ON "PipelineRun"("brandId", "startedAt");
DROP INDEX "MemoryEntry_kind_active_idx";
CREATE INDEX "MemoryEntry_brandId_kind_active_idx" ON "MemoryEntry"("brandId", "kind", "active");
CREATE INDEX "Draft_brandId_status_idx" ON "Draft"("brandId", "status");

ALTER TABLE "AppSettings" ADD CONSTRAINT "AppSettings_id_fkey" FOREIGN KEY ("id") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NewsItem" ADD CONSTRAINT "NewsItem_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PipelineRun" ADD CONSTRAINT "PipelineRun_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProcessedUrl" ADD CONSTRAINT "ProcessedUrl_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MemoryEntry" ADD CONSTRAINT "MemoryEntry_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
