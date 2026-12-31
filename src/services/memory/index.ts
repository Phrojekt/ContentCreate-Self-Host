// Barrel do módulo de memória de alinhamento (RAG — DEC-017/DEC-020/DEC-021).
import { projectConfig } from "@config/project.config";
import { logger } from "@/lib/logger";
import { buildEmbeddingProvider } from "@/services/embedding";
import { embedPendingMemory } from "./memory-control";

export {
  buildRejectedLessonContent,
  deactivateApprovedLessons,
  deactivateRejectedLessons,
  listMemoryEntries,
  recallMemory,
  recallPinnedMemory,
  recordApprovedExample,
  recordRejectedLesson,
} from "./memory-store";
export type {
  MemoryListFilter,
  MemoryListItem,
  RecalledMemory,
  RejectionInput,
} from "./memory-store";
export {
  cleanupLearnedMemory,
  createMemoryEntry,
  deleteMemoryEntry,
  embedPendingMemory,
  restoreFactoryMemory,
  setFactoryActive,
  syncFactoryMemory,
  updateMemoryEntry,
} from "./memory-control";
export type { MemoryCleanupPolicy } from "./memory-control";

/**
 * Indexa as entradas pendentes sem segurar a resposta da tela (o modelo pode
 * levar dezenas de segundos para carregar). Falhou? A próxima rodada retoma.
 */
export function indexMemoryInBackground(): void {
  if (!projectConfig.memory.enabled) return;
  void embedPendingMemory(buildEmbeddingProvider()).catch((err: unknown) =>
    logger.warn({ err }, "Memória: indexação adiada (Ollama fora do ar?)"),
  );
}
