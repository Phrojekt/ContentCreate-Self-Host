// Marcas (multi-marca — DEC-048). Puro: usado no servidor e na tela.
import { projectConfig } from "@config/project.config";
import { z } from "zod";

import {
  defaultSettings,
  settingsSchema,
  type AppSettingsData,
} from "@/lib/settings-schema";

/** A marca que nasce de `config/` (padrão de fábrica). */
export const DEFAULT_BRAND_ID = "default";
/** Cookie com a marca aberta no navegador. */
export const BRAND_COOKIE = "cc_brand";
/** Marca em que a tela foi aberta — vence o cookie (duas abas, duas marcas). */
export const BRAND_HEADER = "x-brand-id";

export interface BrandSummary {
  id: string;
  name: string;
  handle: string;
  networkLabel: string;
  archived: boolean;
  /** Rascunhos esperando revisão. */
  pending: number;
}

const profile = settingsSchema.shape.profile.shape;

/** O mínimo para uma marca existir; o resto se ajusta em Identidade e Fontes. */
export const brandCreateSchema = z.object({
  brandName: profile.brandName,
  handle: profile.handle,
  network: profile.network,
  niche: profile.niche,
  keywords: settingsSchema.shape.keywords.shape.required,
});
export type BrandCreate = z.infer<typeof brandCreateSchema>;

/**
 * Configuração inicial de uma marca nova. Do padrão de fábrica vem só o que não
 * tem assunto (cores, estilo, tom, limpeza da memória): feeds, categorias e
 * imagens de reserva de `config/` são do nicho da marca "default".
 */
export function newBrandSettings(input: BrandCreate): AppSettingsData {
  const factory = defaultSettings();
  return settingsSchema.parse({
    ...factory,
    profile: {
      brandName: input.brandName,
      handle: input.handle,
      network: input.network,
      niche: input.niche,
      audience: `quem acompanha ${input.niche} e quer entender o que cada notícia muda na prática`,
      tone: factory.profile.tone,
    },
    categories: {
      fallback: {
        label: input.niche.slice(0, 24).trim(),
        accent: factory.categories.fallback.accent,
      },
      rules: [],
    },
    keywords: { required: input.keywords, blocked: [] },
    feeds: [],
    instagramAccounts: [],
    newsApiQueries: [],
    imagery: {
      fallbackQueries: [...projectConfig.imagery.neutralQueries],
      fallbackConcept: projectConfig.imagery.neutralConcept,
    },
  });
}

/**
 * Padrão usado quando falta uma seção salva. Para as outras marcas NUNCA é o
 * `config/`: uma seção corrompida não pode encher a fila com o nicho errado.
 */
export function baseSettingsOf(brandId: string): AppSettingsData {
  return brandId === DEFAULT_BRAND_ID
    ? defaultSettings()
    : newBrandSettings({
        brandName: "Marca sem nome",
        handle: "@perfil",
        network: "instagram",
        niche: "Notícias",
        keywords: ["notícia"],
      });
}

/** Iniciais para o selo da marca ("IA & Dados" → "ID"). */
export function brandInitials(name: string): string {
  return name
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
