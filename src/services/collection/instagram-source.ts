// Fonte Instagram — API OFICIAL, com privacidade por desenho (DEC-035).
//
// NÃO é scraping: usa o Business Discovery da Instagram Graph API, que só
// devolve posts PÚBLICOS de contas Business/Creator (perfis pessoais são
// recusados pela própria API). Regras de privacidade aplicadas aqui:
//   • Só as contas que o dono listou em `config/sources.ts` — nada de varrer
//     hashtags, seguidores ou perfis descobertos.
//   • Minimização: pede só legenda, link, data e tipo do post. Nunca
//     comentários, curtidas por usuário, seguidores, marcações ou mídia.
//   • A legenda passa por `sanitizeSocialText`: @menções a terceiros, e-mails
//     e telefones saem ANTES de qualquer persistência ou LLM.
//   • A imagem do post NÃO é reaproveitada (direito autoral + rostos de
//     terceiros) — a capa sai no layout sem foto.

import { canonicalizeUrl } from "@/lib/url";
import type { InstagramAccountConfig, NewsItem, NewsSource } from "@/types";

export const DEFAULT_GRAPH_VERSION = "v24.0";
/** Posts lidos por conta a cada coleta. */
const MEDIA_PER_ACCOUNT = 12;
/** Legenda útil mínima (depois da limpeza) para virar notícia. */
const MIN_CAPTION_CHARS = 120;
const TITLE_MAX_CHARS = 140;

export interface InstagramSourceOptions {
  accessToken: string;
  /** Id da SUA conta Business (quem consulta), não da conta acompanhada. */
  businessAccountId: string;
  graphVersion?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  /** Pausa entre contas (respeita o rate limit da Graph API). */
  delayMs?: number;
  onAccountError?: (account: InstagramAccountConfig, error: unknown) => void;
}

interface GraphMedia {
  caption?: string;
  permalink?: string;
  timestamp?: string;
  media_type?: string;
}
interface GraphResponse {
  business_discovery?: {
    username?: string;
    media?: { data?: GraphMedia[] };
  };
  error?: { message?: string; code?: number };
}

/** Handle válido do Instagram (sem "@"): letras, números, ponto, sublinhado. */
const HANDLE_RE = /^[a-z0-9._]{1,30}$/i;

/**
 * Remove dados pessoais da legenda antes de qualquer uso (DEC-035):
 * @menções (viram "um perfil" — o fato fica, a pessoa não), e-mails,
 * telefones e URLs; hashtags em bloco no fim saem (ruído, não fato).
 * A @ da própria conta acompanhada é mantida (é a fonte creditada).
 */
export function sanitizeSocialText(text: string, ownHandle?: string): string {
  const own = ownHandle?.toLowerCase();
  return (
    text
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "") // e-mails (antes das @menções)
      .replace(
        /(^|[^\w])@([a-z0-9._]{1,30})/gi,
        (_m, pre: string, h: string) =>
          own && h.toLowerCase() === own ? `${pre}@${h}` : `${pre}um perfil`,
      )
      .replace(/https?:\/\/\S+/gi, "")
      // Telefone só com cara de telefone (DDD + hífen) — não come números da notícia.
      .replace(
        /(?:\+\d{1,3}\s?)?(?:\(\d{2,3}\)\s?|\b\d{2,3}\s)\d{4,5}-\d{4}\b/g,
        "",
      )
      .replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, "") // bloco final de hashtags
      .replace(/#([\p{L}\p{N}_]+)/gu, "$1") // hashtag no meio vira palavra
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/** Título = primeira frase/linha da legenda, cortada em limite de palavra. */
export function titleFromCaption(caption: string): string {
  const first = caption.split(/\n|(?<=[.!?])\s/)[0]?.trim() ?? caption;
  if (first.length <= TITLE_MAX_CHARS) return first;
  const cut = first.slice(0, TITLE_MAX_CHARS);
  return `${cut.slice(0, cut.lastIndexOf(" ")).trim()}…`;
}

export class InstagramSource implements NewsSource {
  readonly id = "instagram";
  readonly kind = "instagram" as const;

  private readonly fetchFn: typeof fetch;
  private readonly graphVersion: string;

  constructor(
    private readonly accounts: InstagramAccountConfig[],
    private readonly options: InstagramSourceOptions,
  ) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.graphVersion = options.graphVersion ?? DEFAULT_GRAPH_VERSION;
  }

  async collect(): Promise<NewsItem[]> {
    const items: NewsItem[] = [];
    for (const [i, account] of this.accounts.entries()) {
      if (i > 0 && this.options.delayMs) {
        await new Promise((r) => setTimeout(r, this.options.delayMs));
      }
      try {
        items.push(...(await this.collectAccount(account)));
      } catch (error) {
        this.options.onAccountError?.(account, error);
      }
    }
    return items;
  }

  private async collectAccount(
    account: InstagramAccountConfig,
  ): Promise<NewsItem[]> {
    const handle = account.handle.replace(/^@/, "");
    if (!HANDLE_RE.test(handle)) {
      throw new Error(`handle inválido: "${account.handle}"`);
    }
    // Campos MÍNIMOS — nada de comentários, curtidas, seguidores ou mídia.
    const fields = `business_discovery.username(${handle}){username,media.limit(${MEDIA_PER_ACCOUNT}){caption,permalink,timestamp,media_type}}`;
    const url = new URL(
      `https://graph.facebook.com/${this.graphVersion}/${encodeURIComponent(this.options.businessAccountId)}`,
    );
    url.searchParams.set("fields", fields);

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      this.options.timeoutMs ?? 10_000,
    );
    let body: GraphResponse;
    try {
      // Token no cabeçalho, nunca na URL (não vaza em log/erro).
      const res = await this.fetchFn(url.href, {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${this.options.accessToken}` },
      });
      body = (await res.json()) as GraphResponse;
      if (!res.ok || body.error) {
        throw new Error(
          `Graph API ${res.status}: ${body.error?.message ?? "erro desconhecido"}`,
        );
      }
    } finally {
      clearTimeout(timer);
    }

    const sourceName = account.sourceName ?? `Instagram @${handle}`;
    const media = body.business_discovery?.media?.data ?? [];
    return media
      .map((m) => this.toNewsItem(m, handle, sourceName))
      .filter((n): n is NewsItem => n !== null);
  }

  private toNewsItem(
    media: GraphMedia,
    handle: string,
    sourceName: string,
  ): NewsItem | null {
    if (!media.permalink || !media.caption) return null;
    const caption = sanitizeSocialText(media.caption, handle);
    if (caption.length < MIN_CAPTION_CHARS) return null;
    const published = media.timestamp ? new Date(media.timestamp) : new Date();
    return {
      title: titleFromCaption(caption),
      summary: caption,
      url: media.permalink,
      canonicalUrl: canonicalizeUrl(media.permalink),
      source: sourceName,
      publishedAt: Number.isNaN(published.getTime()) ? new Date() : published,
      // Sem imageUrl de propósito (DEC-035): a mídia do post não é reaproveitada.
    };
  }
}
