// Configurações editáveis pela interface (DEC-027): schema Zod + padrão de
// fábrica vindo de config/. Puro (sem banco): o store em
// services/settings/settings-store.ts persiste e lê.

import { keywords as defaultKeywords } from "@config/keywords";
import { projectConfig } from "@config/project.config";
import {
  instagramAccounts as defaultInstagram,
  newsApiQueries as defaultNewsQueries,
  rssFeeds as defaultFeeds,
} from "@config/sources";
import { z } from "zod";

import {
  allCategories,
  DEFAULT_CATEGORY_ID,
  defaultCategories,
  MAX_CATEGORY_RULES,
} from "@/lib/categories";
import { isPublicHttpUrl } from "@/lib/link-guard";
import {
  DEFAULT_TEMPLATE_STYLE,
  TEMPLATE_STYLE_IDS,
} from "@/constants/rendering";
import type { RenderTheme, TemplateStyle, TemplateVariant } from "@/types/post";

export const SOCIAL_NETWORKS = {
  instagram: "Instagram",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  threads: "Threads",
  x: "X (Twitter)",
  facebook: "Facebook",
} as const;
export type SocialNetwork = keyof typeof SOCIAL_NETWORKS;

const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "cor no formato #RRGGBB");

const keywordList = z
  .array(z.string().trim().min(1).max(80))
  .max(300, "no máximo 300 palavras")
  .transform((list) => {
    const seen = new Set<string>();
    return list.filter((k) => {
      const key = k.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

/** Rótulo da categoria — desenhado no slide entre colchetes, em maiúsculas. */
const categoryLabel = z
  .string()
  .trim()
  .min(1, "dê um nome à categoria")
  .max(24, "nome da categoria com no máximo 24 caracteres")
  .transform((l) => l.toUpperCase());

export const feedSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "id só com letras minúsculas, números e hífen"),
  sourceName: z.string().trim().min(1, "dê um nome à fonte").max(80),
  url: z
    .string()
    .trim()
    .max(500)
    .refine(isPublicHttpUrl, "endereço público começando com http(s)://"),
  enabled: z.boolean().default(true),
});
export type FeedSetting = z.infer<typeof feedSchema>;

/** Conta Business/Creator pública do Instagram (API oficial — DEC-035). */
export const instagramAccountSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9._-]+$/, "id inválido"),
  handle: z
    .string()
    .trim()
    .transform((h) => h.replace(/^@/, "").toLowerCase())
    .pipe(
      z
        .string()
        .regex(
          /^[a-z0-9._]{1,30}$/,
          "@ inválido (letras, números, ponto e sublinhado)",
        ),
    ),
  sourceName: z.string().trim().max(80).optional(),
  enabled: z.boolean().default(true),
});
export type InstagramAccountSetting = z.infer<typeof instagramAccountSchema>;

/** Busca em API de notícias (precisa de NEWS_API_KEY no servidor). */
export const newsApiQuerySchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "id só com letras minúsculas, números e hífen"),
  query: z.string().trim().min(2, "escreva o que buscar").max(300),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2}$/, "idioma com duas letras (ex.: pt)"),
  provider: z.enum(["newsapi", "gnews", "newsdata"]),
  enabled: z.boolean().default(true),
});
export type NewsApiQuerySetting = z.infer<typeof newsApiQuerySchema>;

export const settingsSchema = z.object({
  profile: z.object({
    brandName: z
      .string()
      .trim()
      .min(1, "o nome da marca é obrigatório")
      .max(40),
    handle: z
      .string()
      .trim()
      .regex(
        /^@?[A-Za-z0-9._]{1,40}$/,
        "o @ só aceita letras, números, ponto e _",
      )
      .transform((h) => (h.startsWith("@") ? h : `@${h}`)),
    network: z.enum(
      Object.keys(SOCIAL_NETWORKS) as [SocialNetwork, ...SocialNetwork[]],
    ),
    /** Tema/nicho em poucas palavras — entra no prompt (ex.: "IA e Dados"). */
    niche: z.string().trim().min(2, "descreva o tema").max(60),
    /** Para quem o assistente escreve (DEC-047). `.default` = registros antigos. */
    audience: z
      .string()
      .trim()
      .min(3, "descreva o público")
      .max(300)
      .default(projectConfig.writing.audience),
    /** Voz do texto (ex.: "sóbria: informa, não vende"). */
    tone: z
      .string()
      .trim()
      .min(3, "descreva o tom")
      .max(200)
      .default(projectConfig.writing.tone),
  }),
  colors: z.object({
    background: hex,
    surface: hex,
    grid: hex,
    title: hex,
    muted: hex,
    // Tons claros (DEC-030). `.default` mantém válidos os registros salvos
    // antes deles existirem (sem isso a seção inteira voltaria ao padrão).
    paper: hex.default(projectConfig.theme.design.colors.paper),
    ink: hex.default(projectConfig.theme.design.colors.ink),
    inkMuted: hex.default(projectConfig.theme.design.colors.inkMuted),
  }),
  categories: z.object({
    fallback: z.object({ label: categoryLabel, accent: hex }),
    rules: z
      .array(
        z.object({
          id: z
            .string()
            .trim()
            .min(1)
            .max(40)
            .regex(
              /^[a-z0-9-]+$/,
              "id só com letras minúsculas, números e hífen",
            )
            .refine((id) => id !== DEFAULT_CATEGORY_ID, "id reservado"),
          label: categoryLabel,
          accent: hex,
          keywords: keywordList.refine(
            (l) => l.length > 0,
            "cada categoria precisa de ao menos uma palavra",
          ),
        }),
      )
      .max(
        MAX_CATEGORY_RULES,
        `no máximo ${MAX_CATEGORY_RULES} categorias além da padrão`,
      )
      .refine(
        (r) => new Set(r.map((x) => x.id)).size === r.length,
        "duas categorias com o mesmo id",
      ),
  }),
  keywords: z.object({
    required: keywordList.refine(
      (l) => l.length > 0,
      "informe ao menos uma palavra do tema",
    ),
    blocked: keywordList,
  }),
  /** Estilo visual padrão dos posts (DEC-030); cada rascunho pode trocar. */
  design: z.object({
    style: z.enum(TEMPLATE_STYLE_IDS),
  }),
  feeds: z
    .array(feedSchema)
    .max(60, "no máximo 60 feeds")
    .refine(
      (f) => new Set(f.map((x) => x.id)).size === f.length,
      "dois feeds com o mesmo id",
    ),
  instagramAccounts: z
    .array(instagramAccountSchema)
    .max(20, "no máximo 20 contas")
    .refine(
      (a) => new Set(a.map((x) => x.handle)).size === a.length,
      "a mesma conta duas vezes",
    ),
  newsApiQueries: z
    .array(newsApiQuerySchema)
    .max(20, "no máximo 20 buscas")
    .refine(
      (q) => new Set(q.map((x) => x.id)).size === q.length,
      "duas buscas com o mesmo id",
    ),
  /** Imagens de reserva, quando nada casa com o assunto da notícia (inglês). */
  imagery: z.object({
    fallbackQueries: z
      .array(z.string().trim().min(3).max(60))
      .min(1, "informe ao menos uma busca")
      .max(10, "no máximo 10 buscas"),
    fallbackConcept: z.string().trim().min(10, "descreva a cena").max(260),
  }),
  /** Limpeza automática do que foi aprendido por feedback (DEC-047). */
  memory: z.object({
    autoCleanup: z.boolean(),
    maxIdleDays: z.number().int().min(30, "mínimo de 30 dias").max(3650),
    maxLearned: z.number().int().min(10, "mínimo de 10 entradas").max(1000),
  }),
});

export type AppSettingsData = z.infer<typeof settingsSchema>;

/** Seções que a UI salva separadamente (PATCH parcial). */
export const settingsPatchSchema = settingsSchema.partial();
export type AppSettingsPatch = z.infer<typeof settingsPatchSchema>;

/** Padrão de fábrica = exatamente o que está em config/ hoje. */
export function defaultSettings(): AppSettingsData {
  const c = projectConfig.theme.design.colors;
  return {
    profile: {
      brandName: projectConfig.theme.design.brand,
      handle: projectConfig.social.instagramHandle,
      network: "instagram",
      niche: projectConfig.theme.name,
      audience: projectConfig.writing.audience,
      tone: projectConfig.writing.tone,
    },
    colors: {
      background: c.background,
      surface: c.surface,
      grid: c.grid,
      title: c.title,
      muted: c.muted,
      paper: c.paper,
      ink: c.ink,
      inkMuted: c.inkMuted,
    },
    categories: defaultCategories(),
    keywords: {
      required: [...defaultKeywords.required],
      blocked: [...defaultKeywords.blocked],
    },
    design: { style: DEFAULT_TEMPLATE_STYLE },
    feeds: defaultFeeds.map((f) => ({ ...f, enabled: true })),
    instagramAccounts: defaultInstagram.map((a) => ({ ...a, enabled: true })),
    newsApiQueries: defaultNewsQueries.map((q) => ({ ...q, enabled: true })),
    imagery: {
      fallbackQueries: [...projectConfig.imagery.fallbackQueries],
      fallbackConcept: projectConfig.imagery.fallbackConcept,
    },
    memory: { autoCleanup: true, maxIdleDays: 180, maxLearned: 200 },
  };
}

/**
 * Lê o JSON salvo sobre o padrão, seção por seção: uma seção inválida (ex.:
 * schema antigo) cai no padrão sem derrubar as outras. Puro. `base` é o padrão
 * da marca (DEC-048); sem ele, o de `config/`.
 */
export function resolveSettings(
  raw: unknown,
  base: AppSettingsData = defaultSettings(),
): AppSettingsData {
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const out: AppSettingsData = { ...base };
  // Migração: registros de antes da DEC-028 guardavam os destaques em
  // `colors.accents` — viram as cores das 4 categorias padrão.
  if (!("categories" in obj)) {
    const legacy = (
      obj.colors as { accents?: Record<string, unknown> } | undefined
    )?.accents;
    if (legacy && typeof legacy === "object") {
      const pick = (k: string, fb: string) =>
        typeof legacy[k] === "string" &&
        /^#[0-9a-fA-F]{6}$/.test(legacy[k] as string)
          ? (legacy[k] as string)
          : fb;
      out.categories = {
        fallback: {
          ...base.categories.fallback,
          accent: pick("default", base.categories.fallback.accent),
        },
        rules: base.categories.rules.map((r) => ({
          ...r,
          accent: pick(r.id, r.accent),
        })),
      };
    }
  }
  for (const key of [
    "profile",
    "colors",
    "categories",
    "keywords",
    "design",
    "feeds",
    "instagramAccounts",
    "newsApiQueries",
    "imagery",
    "memory",
  ] as const) {
    if (!(key in obj)) continue;
    const parsed = settingsSchema.shape[key].safeParse(obj[key]);
    if (parsed.success) (out as Record<string, unknown>)[key] = parsed.data;
  }
  return out;
}

/**
 * Temas do renderer: um por categoria (padrão + regras), com as cores fixas,
 * a cor e o rótulo da categoria. O layout não muda.
 */
export function themesFromSettings(
  s: AppSettingsData,
): Record<TemplateVariant, RenderTheme> {
  const overlay = projectConfig.theme.design.colors.overlay;
  const themes: Record<TemplateVariant, RenderTheme> = {};
  for (const cat of allCategories(s.categories)) {
    themes[cat.id] = {
      fontFamily: projectConfig.theme.design.fontFamily,
      brand: s.profile.brandName,
      categoryLabel: cat.label,
      colors: {
        background: s.colors.background,
        surface: s.colors.surface,
        grid: s.colors.grid,
        title: s.colors.title,
        muted: s.colors.muted,
        accent: cat.accent,
        overlay,
        paper: s.colors.paper,
        ink: s.colors.ink,
        inkMuted: s.colors.inkMuted,
      },
    };
  }
  return themes;
}

/** Perfil usado pelo prompt e pelo verificador. */
export interface BrandProfile {
  brandName: string;
  handle: string;
  networkLabel: string;
  niche: string;
  /** Ausentes → padrão de config/. */
  audience?: string;
  tone?: string;
}

export function brandProfileOf(s: AppSettingsData): BrandProfile {
  return {
    brandName: s.profile.brandName,
    handle: s.profile.handle,
    networkLabel: SOCIAL_NETWORKS[s.profile.network],
    niche: s.profile.niche,
    audience: s.profile.audience,
    tone: s.profile.tone,
  };
}

/** Feeds ativos no formato da coleta. */
export function activeFeeds(s: AppSettingsData) {
  return s.feeds
    .filter((f) => f.enabled)
    .map(({ id, url, sourceName }) => ({ id, url, sourceName }));
}

/** Buscas em API de notícias ativas, no formato da coleta. */
export function activeNewsApiQueries(s: AppSettingsData) {
  return s.newsApiQueries
    .filter((q) => q.enabled)
    .map(({ id, query, language, provider }) => ({
      id,
      query,
      language,
      provider,
    }));
}

/** Contas do Instagram ativas, no formato da coleta. */
export function activeInstagramAccounts(s: AppSettingsData) {
  return s.instagramAccounts
    .filter((a) => a.enabled)
    .map(({ id, handle, sourceName }) => ({
      id,
      handle,
      ...(sourceName ? { sourceName } : {}),
    }));
}

/**
 * Aparência dos posts vinda da Marca (DEC-030): estilo padrão + @ do perfil
 * (assinatura nos estilos que mostram autoria).
 */
export interface PostLook {
  style: TemplateStyle;
  handle: string;
}

export function postLookOf(s: AppSettingsData): PostLook {
  return { style: s.design.style, handle: s.profile.handle };
}
