import { NextResponse } from "next/server";
import { z } from "zod";

import { TEMPLATE_STYLE_IDS } from "@/constants/rendering";
import { toErrorResponse } from "@/lib/errors";
import { sampleCarousel } from "@/lib/brand-sample";
import { themesFromSettings } from "@/lib/settings-schema";
import {
  buildDefaultRenderer,
  buildRendererFromSettings,
  resolveFormat,
} from "@/services/publishing";
import { requestBrandId } from "@/services/brands/current-brand";
import { getEffectiveSettings } from "@/services/settings/settings-store";

const querySchema = z.object({
  /** Id da categoria (DEC-028). Desconhecida → categoria padrão. */
  variant: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .default("default"),
  /** Estilo visual (DEC-030). Ausente → o padrão salvo na Marca. */
  style: z.enum(TEMPLATE_STYLE_IDS).optional(),
  /** Slide do carrossel de demonstração (1–6). Default: a capa. */
  slide: z.coerce.number().int().min(1).max(6).default(1),
  /**
   * Prévia de uma paleta AINDA NÃO SALVA (editor de cores): os 8 tons base
   * em hex sem "#", separados por "." — fundo, superfície, linhas, título,
   * texto secundário, papel, tinta, tinta secundária.
   */
  tones: z
    .string()
    .regex(/^([0-9a-fA-F]{6}\.){7}[0-9a-fA-F]{6}$/)
    .optional(),
});

const TONE_KEYS = [
  "background",
  "surface",
  "grid",
  "title",
  "muted",
  "paper",
  "ink",
  "inkMuted",
] as const;

/** PNG de demonstração (conteúdo fictício) — tela Marca e seletor de estilo. */
export async function GET(request: Request) {
  try {
    const { variant, style, slide, tones } = querySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const settings = await getEffectiveSettings(await requestBrandId(request));
    const data = sampleCarousel(
      variant,
      style ?? settings.design.style,
      settings.profile.handle,
    )[slide - 1]!;
    const renderer = tones
      ? buildDefaultRenderer(
          themesFromSettings({
            ...settings,
            colors: {
              ...settings.colors,
              ...Object.fromEntries(
                tones.split(".").map((h, i) => [TONE_KEYS[i]!, `#${h}`]),
              ),
            },
          }),
        )
      : buildRendererFromSettings(settings);
    const image = await renderer.render(data, {
      format: resolveFormat(),
    });
    return new NextResponse(new Uint8Array(image.buffer), {
      headers: {
        "content-type": "image/png",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
