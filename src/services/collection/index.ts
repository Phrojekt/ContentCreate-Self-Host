import {
  instagramAccounts,
  newsApiQueries as configQueries,
  rssFeeds,
} from "@config/sources";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { InstagramSource } from "@/services/collection/instagram-source";
import { NewsApiSource } from "@/services/collection/news-api-source";
import { RssSource } from "@/services/collection/rss-source";
import type {
  InstagramAccountConfig,
  NewsApiQueryConfig,
  NewsItem,
  NewsSource,
  RssFeedConfig,
} from "@/types";

export { RssSource } from "@/services/collection/rss-source";
export { NewsApiSource } from "@/services/collection/news-api-source";
export {
  InstagramSource,
  sanitizeSocialText,
} from "@/services/collection/instagram-source";
export type { RssSourceOptions } from "@/services/collection/rss-source";
export type { NewsApiSourceOptions } from "@/services/collection/news-api-source";

export interface CollectResult {
  items: NewsItem[];
  /** Contagem de itens por nome de fonte (diagnóstico). */
  bySource: Record<string, number>;
  /** Fontes que falharam por completo. */
  errors: { sourceId: string; error: unknown }[];
}

/**
 * Monta as fontes a partir de `config/sources.ts` + env (composition root).
 * É o ÚNICO ponto que conhece a config do nicho — os coletores em si são
 * genéricos. Sem feeds/queries configurados, devolve `[]`.
 */
export interface CollectHooks {
  /** Feed RSS que falhou nesta coleta (saúde por fonte — UI-31). */
  onFeedFailed?: (sourceName: string) => void;
  /** Feeds a coletar (DEC-027). Default: config/sources.ts. */
  feeds?: RssFeedConfig[];
  /** Contas do Instagram (DEC-035). Default: config/sources.ts. */
  instagram?: InstagramAccountConfig[];
  /** Buscas em API de notícias (DEC-048). Default: config/sources.ts. */
  newsApiQueries?: NewsApiQueryConfig[];
}

export function buildConfiguredSources(hooks: CollectHooks = {}): NewsSource[] {
  const sources: NewsSource[] = [];

  const feeds = hooks.feeds ?? rssFeeds;
  if (feeds.length > 0) {
    sources.push(
      new RssSource(feeds, {
        onFeedError: (feed, error) => {
          hooks.onFeedFailed?.(feed.sourceName);
          logger.warn(
            { feedId: feed.id, err: errorMessage(error) },
            "Falha ao coletar feed RSS",
          );
        },
      }),
    );
  }

  const newsApiQueries = hooks.newsApiQueries ?? configQueries;
  if (newsApiQueries.length > 0) {
    if (!env.NEWS_API_KEY) {
      logger.warn(
        "NEWS_API_KEY ausente: queries de News API serão ignoradas nesta coleta.",
      );
    } else {
      sources.push(
        new NewsApiSource(newsApiQueries, {
          apiKey: env.NEWS_API_KEY,
          delayMs: 250,
          onQueryError: (query, error) =>
            logger.warn(
              { queryId: query.id, err: errorMessage(error) },
              "Falha em query de News API",
            ),
        }),
      );
    }
  }

  const igAccounts = hooks.instagram ?? instagramAccounts;
  if (igAccounts.length > 0) {
    if (!env.INSTAGRAM_GRAPH_TOKEN || !env.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
      logger.warn(
        "INSTAGRAM_GRAPH_TOKEN/INSTAGRAM_BUSINESS_ACCOUNT_ID ausentes: contas do Instagram ignoradas (sem API oficial não há coleta — nunca scraping).",
      );
    } else {
      sources.push(
        new InstagramSource(igAccounts, {
          accessToken: env.INSTAGRAM_GRAPH_TOKEN,
          businessAccountId: env.INSTAGRAM_BUSINESS_ACCOUNT_ID,
          ...(env.INSTAGRAM_GRAPH_VERSION
            ? { graphVersion: env.INSTAGRAM_GRAPH_VERSION }
            : {}),
          delayMs: 500,
          onAccountError: (account, error) => {
            hooks.onFeedFailed?.(
              account.sourceName ?? `Instagram @${account.handle}`,
            );
            logger.warn(
              { account: account.handle, err: errorMessage(error) },
              "Falha ao coletar conta do Instagram",
            );
          },
        }),
      );
    }
  }

  return sources;
}

/**
 * Executa as fontes em paralelo, de forma resiliente: uma fonte que falha por
 * completo não derruba as outras (ex.: API cai, RSS continua — DEC, fallback).
 */
export async function collectFromSources(
  sources: NewsSource[],
): Promise<CollectResult> {
  const perSource = await Promise.allSettled(
    sources.map((source) => source.collect()),
  );

  const items: NewsItem[] = [];
  const errors: { sourceId: string; error: unknown }[] = [];

  for (const [index, result] of perSource.entries()) {
    const source = sources[index];
    if (!source) continue;
    if (result.status === "fulfilled") {
      items.push(...result.value);
    } else {
      errors.push({ sourceId: source.id, error: result.reason });
    }
  }

  const bySource: Record<string, number> = {};
  for (const item of items) {
    bySource[item.source] = (bySource[item.source] ?? 0) + 1;
  }

  return { items, bySource, errors };
}

/** Atalho: monta as fontes do nicho e coleta. */
export async function collect(
  hooks: CollectHooks = {},
): Promise<CollectResult> {
  return collectFromSources(buildConfiguredSources(hooks));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
