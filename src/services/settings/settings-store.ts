import { baseSettingsOf, DEFAULT_BRAND_ID } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import {
  resolveSettings,
  settingsSchema,
  type AppSettingsData,
  type AppSettingsPatch,
} from "@/lib/settings-schema";

/** Configuração efetiva a partir do JSON salvo (ou da falta dele). */
export function settingsFromRow(
  brandId: string,
  data: string | null,
): AppSettingsData {
  const base = baseSettingsOf(brandId);
  if (data === null) return base;
  try {
    return resolveSettings(JSON.parse(data) as unknown, base);
  } catch {
    logger.warn({ brandId }, "Configurações ilegíveis — usando o padrão");
    return base;
  }
}

async function readSettings(brandId: string): Promise<AppSettingsData> {
  const row = await prisma.appSettings.findUnique({ where: { id: brandId } });
  return settingsFromRow(brandId, row?.data ?? null);
}

/**
 * Configuração efetiva da marca (DEC-027/DEC-048): o que foi salvo pela UI sobre
 * o padrão. Na marca de fábrica, erro de banco devolve o padrão de `config/`.
 * Nas outras o erro sobe: não há padrão que seja delas, e seguir com outro
 * nicho encheria a fila de posts errados.
 */
export async function getEffectiveSettings(
  brandId: string,
): Promise<AppSettingsData> {
  try {
    return await readSettings(brandId);
  } catch (err) {
    if (brandId !== DEFAULT_BRAND_ID) throw err;
    logger.warn(
      { err },
      "Configurações indisponíveis — usando o padrão de config/",
    );
    return baseSettingsOf(brandId);
  }
}

/** Salva seções (merge sobre a configuração efetiva) e devolve o resultado. */
export async function saveSettings(
  brandId: string,
  patch: AppSettingsPatch,
): Promise<AppSettingsData> {
  // Leitura estrita: mesclar sobre o padrão após um erro apagaria o que há salvo.
  const current = await readSettings(brandId);
  const next = settingsSchema.parse({ ...current, ...patch });
  await prisma.appSettings.upsert({
    where: { id: brandId },
    create: { id: brandId, data: JSON.stringify(next) },
    update: { data: JSON.stringify(next) },
  });
  return next;
}

/**
 * "Restaurar padrão". A marca de fábrica volta inteira a `config/`. As outras
 * não têm perfil nem fontes de fábrica: só cores, estilo e limpeza voltam.
 */
export async function resetSettings(brandId: string): Promise<AppSettingsData> {
  const base = baseSettingsOf(brandId);
  if (brandId !== DEFAULT_BRAND_ID) {
    const { colors, design, memory } = base;
    return saveSettings(brandId, { colors, design, memory });
  }
  await prisma.appSettings.deleteMany({ where: { id: brandId } });
  return base;
}
