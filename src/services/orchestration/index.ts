// Barrel + composition root do Bloco 5 (Orquestração).
import { projectConfig } from "@config/project.config";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  buildEmbeddingProvider,
  type EmbeddingProvider,
} from "@/services/embedding";
import {
  buildArticleExtractor,
  HttpArticleExtractor,
} from "@/services/enrichment";
import { buildImageSelector } from "@/services/imagery";
import { AgenticRagProvider } from "@/services/llm/agentic-rag-provider";
import { AnthropicLlmProvider } from "@/services/llm/anthropic-provider";
import type { LlmProvider } from "@/services/llm/llm-provider";
import type { JsonCompleter } from "@/services/llm/slide-assist";
import {
  activeFeeds,
  activeInstagramAccounts,
  activeNewsApiQueries,
  brandProfileOf,
  type BrandProfile,
} from "@/lib/settings-schema";
import { getEffectiveSettings } from "@/services/settings/settings-store";
import { listActiveBrandIds } from "@/services/brands/brand-store";
import type { CategoriesConfig } from "@/lib/categories";
import { OllamaLlmProvider } from "@/services/llm/ollama-provider";
import {
  cleanupLearnedMemory,
  embedPendingMemory,
  recallMemory,
  recallPinnedMemory,
  syncFactoryMemory,
} from "@/services/memory";
import { generateDraftFromLink } from "@/services/pipeline/from-link";
import { runPipeline } from "@/services/pipeline/pipeline";
import { saveDraft } from "@/services/storage/draft-store";
import {
  filterAlreadyProcessed,
  markAsProcessed,
  saveNewsItem,
  saveNewsItemImage,
} from "@/services/storage/news-item-store";
import { outputDir, purgeExpiredRejected } from "@/services/publishing";
import {
  acquirePipelineLock,
  lockHolderId,
  releasePipelineLock,
} from "@/services/storage/pipeline-lock-store";
import type { Notifier } from "@/types";
import { NoopNotifier } from "./noop-notifier";
import { finishRun, startRun } from "@/services/storage/pipeline-run-store";
import {
  runOrchestratedPipeline,
  type OrchestrationOutcome,
  type RunTriggerKind,
} from "./orchestrator";
import { TelegramNotifier } from "./telegram-notifier";

export {
  runOrchestratedPipeline,
  formatRunReport,
  runStatusOf,
  shouldNotify,
} from "./orchestrator";
export type {
  OrchestrationOutcome,
  OrchestrateDeps,
  RunLog,
  RunTriggerKind,
} from "./orchestrator";
export { TelegramNotifier } from "./telegram-notifier";
export { NoopNotifier } from "./noop-notifier";
export { startScheduler } from "./scheduler";
export type { SchedulerDeps, ScheduleFn } from "./scheduler";

/** Notifier default: Telegram se configurado; senão só loga (NoopNotifier). */
export function buildNotifier(): Notifier {
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    return new TelegramNotifier(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID);
  }
  return new NoopNotifier();
}

/**
 * LLM default. Prioridade:
 * 1. LLM_API_KEY presente → Anthropic (Claude Haiku, pago por token).
 * 2. Caso contrário → Ollama local (sem custo; requer `ollama serve`).
 *    Modelo: OLLAMA_MODEL (default "qwen2.5:7b"). URL: OLLAMA_URL (default localhost:11434).
 *
 * `AgenticRagProvider` (DEC-017) envolve o provedor: recupera memória de
 * alinhamento (DEC-020) e reinterpreta/regenera quando a qualidade fica abaixo
 * do piso — substitui o antigo `QualityGatedProvider`. Sem `embedder`
 * (memória desligada ou Ollama de embeddings fora do ar), funciona só com o
 * feedback corretivo entre tentativas (fail-safe).
 */
function buildInnerProvider(
  profile?: BrandProfile,
): AnthropicLlmProvider | OllamaLlmProvider {
  return env.LLM_API_KEY
    ? new AnthropicLlmProvider(env.LLM_API_KEY, undefined, profile)
    : new OllamaLlmProvider({
        baseUrl: env.OLLAMA_URL,
        model: env.OLLAMA_MODEL,
        timeoutMs: env.OLLAMA_TIMEOUT_MS,
        numCtx: env.OLLAMA_NUM_CTX,
        keepAlive: env.OLLAMA_KEEP_ALIVE,
        ...(profile ? { profile } : {}),
      });
}

/** Completer de JSON para o ajuste de um slide (UI-34) — mesmo provedor da esteira. */
export function buildSlideCompleter(profile?: BrandProfile): JsonCompleter {
  return buildInnerProvider(profile);
}

/**
 * LLM default da esteira: provedor puro (acima) dentro do AgenticRagProvider,
 * com a memória ligada à marca (DEC-048).
 */
export function buildLlm(
  brandId: string,
  embedder?: EmbeddingProvider,
  profile?: BrandProfile,
  categories?: CategoriesConfig,
): LlmProvider {
  const inner = buildInnerProvider(profile);
  return new AgenticRagProvider(inner, {
    ...(profile ? { handle: profile.handle, niche: profile.niche } : {}),
    ...(categories ? { categories } : {}),
    ...(embedder ? { embedder } : {}),
    ...(projectConfig.memory.enabled
      ? {
          recallPinned: (category) => recallPinnedMemory(brandId, category),
          recallMemory: (e, text, opts) =>
            recallMemory(e, text, { ...opts, brandId }),
        }
      : {}),
    memoryTopK: projectConfig.memory.topK,
  });
}

/** Leva `config/` ao banco e indexa o que falta, antes de gerar. Fail-safe. */
async function refreshMemory(
  brandId: string,
  embedder: EmbeddingProvider,
): Promise<void> {
  try {
    await syncFactoryMemory(brandId);
    await embedPendingMemory(embedder);
  } catch (err) {
    logger.warn({ err }, "Sync/indexação da memória falhou (fail-safe)");
  }
}

/**
 * Roda a esteira de cada marca em uso, uma de cada vez (dividem o mesmo LLM).
 * Usada pelo agendador e pela CLI. Uma marca com problema não impede as outras;
 * marca ainda sem fonte é pulada.
 */
export async function runPipelineForAllBrands(
  trigger: RunTriggerKind,
): Promise<{ brandId: string; outcome?: OrchestrationOutcome }[]> {
  const done: { brandId: string; outcome?: OrchestrationOutcome }[] = [];
  for (const brandId of await listActiveBrandIds()) {
    try {
      const s = await getEffectiveSettings(brandId);
      const sources =
        activeFeeds(s).length +
        activeInstagramAccounts(s).length +
        activeNewsApiQueries(s).length;
      if (sources === 0) {
        logger.info({ brandId }, "Esteira: marca sem fontes ativas — pulada");
        continue;
      }
      done.push({ brandId, outcome: await runPipelineOnce(brandId, trigger) });
    } catch (err) {
      logger.error({ err, brandId }, "Esteira: a rodada da marca não começou");
      done.push({ brandId });
    }
  }
  return done;
}

/**
 * Roda a esteira de UMA marca, orquestrada (timing + notificação). Entrada
 * única usada pela rota manual, pela CLI e pelo agendador.
 */
export async function runPipelineOnce(
  brandId: string,
  trigger: RunTriggerKind = "MANUAL",
): Promise<OrchestrationOutcome> {
  // Um único embedder serve a dedup semântica (Bloco 2) E a memória de
  // alinhamento (Bloco 2 — LLM); qualquer um dos dois habilitado já o constrói.
  const embedder =
    projectConfig.dedup.semantic.enabled || projectConfig.memory.enabled
      ? buildEmbeddingProvider()
      : undefined;

  if (embedder && projectConfig.memory.enabled) {
    await refreshMemory(brandId, embedder);
  }

  // Identidade, palavras-chave e feeds editáveis na UI (DEC-027).
  const settings = await getEffectiveSettings(brandId);
  const llm = buildLlm(
    brandId,
    projectConfig.memory.enabled ? embedder : undefined,
    brandProfileOf(settings),
    settings.categories,
  );
  const notifier = buildNotifier();
  const extractor = buildArticleExtractor();
  // Trava de concorrência: serializa rodadas (rota + CLI + agendador) para evitar
  // duplicação de rascunhos quando duas disparam ao mesmo tempo.
  const holder = lockHolderId();
  const outcome = await runOrchestratedPipeline({
    run: ({ runId }) =>
      runPipeline(llm, {
        brandId,
        embedder,
        extractor,
        feeds: activeFeeds(settings),
        instagram: activeInstagramAccounts(settings),
        newsApiQueries: activeNewsApiQueries(settings),
        keywords: settings.keywords,
        selectImage: buildImageSelector(settings.imagery),
        ...(runId ? { pipelineRunId: runId } : {}),
      }),
    trigger,
    runLog: {
      start: (kind, startedAt) => startRun(brandId, kind, startedAt),
      finish: finishRun,
    },
    notifier,
    brandName: settings.profile.brandName,
    lock: {
      acquire: () => acquirePipelineLock(holder),
      release: () => releasePipelineLock(),
    },
  });

  // Expurgo dos descartados vencidos (UI-30) — best-effort, nunca derruba a rodada.
  if (!outcome.skipped) {
    try {
      await purgeExpiredRejected(
        brandId,
        new Date(),
        projectConfig.retention.rejectedDays,
        { outputDir: outputDir() },
      );
    } catch (err) {
      logger.warn({ err }, "Expurgo de descartados falhou (fail-safe)");
    }
    try {
      await cleanupLearnedMemory(brandId, new Date(), settings.memory);
    } catch (err) {
      logger.warn({ err }, "Limpeza da memória falhou (fail-safe)");
    }
  }
  return outcome;
}

/**
 * Gera um rascunho a partir de um link colado na UI (UI-33, DEC-026) com a
 * composição default (mesmo LLM/memória da esteira, mesmo lock).
 */
export async function generateFromLinkOnce(brandId: string, url: string) {
  const embedder = projectConfig.memory.enabled
    ? buildEmbeddingProvider()
    : undefined;
  if (embedder) await refreshMemory(brandId, embedder);
  const settings = await getEffectiveSettings(brandId);
  const llm = buildLlm(
    brandId,
    embedder,
    brandProfileOf(settings),
    settings.categories,
  );
  const extractor = new HttpArticleExtractor();
  const holder = lockHolderId();
  return generateDraftFromLink(url, {
    llm,
    extractPage: (u) => extractor.extractPage(u),
    lock: {
      acquire: () => acquirePipelineLock(holder),
      release: () => releasePipelineLock(),
    },
    isProcessed: async (item) =>
      (await filterAlreadyProcessed(brandId, [item])).length === 0,
    saveNewsItem: (item) => saveNewsItem(brandId, item),
    saveDraft: (input) => saveDraft({ ...input, brandId }),
    markAsProcessed: (items) => markAsProcessed(brandId, items),
    selectImage: buildImageSelector(settings.imagery),
    saveNewsItemImage,
  });
}
