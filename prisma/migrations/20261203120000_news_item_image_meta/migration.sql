-- DEC-034: relatório da seleção/validação da imagem da capa.
-- Escrita à mão (aditiva) para não arrastar o DROP do índice HNSW do pgvector
-- que o `migrate dev` gera por não enxergar o índice.
ALTER TABLE "NewsItem" ADD COLUMN "imageMeta" TEXT;
