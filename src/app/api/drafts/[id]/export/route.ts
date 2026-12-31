import { postLookOf } from "@/lib/settings-schema";
import { NextResponse } from "next/server";
import { z } from "zod";

import { TEMPLATE_STYLE_IDS } from "@/constants/rendering";
import { AppError, toErrorResponse } from "@/lib/errors";
import { buildExport, type ExportFormat } from "@/services/export/post-export";
import {
  buildDraftSlides,
  buildRendererFromSettings,
  resolveFormat,
} from "@/services/publishing";
import { getEffectiveSettings } from "@/services/settings/settings-store";
import { getDraftDetail } from "@/services/storage/draft-store";

const querySchema = z.object({
  format: z.enum(["png", "svg", "pdf", "psd"]),
  /** Exporta em outro estilo SEM mudar o rascunho (DEC-030). */
  style: z.enum(TEMPLATE_STYLE_IDS).optional(),
  /** Só um slide (1-based). Ausente → todos. */
  slide: z.coerce.number().int().min(1).optional(),
});

/**
 * Exportação do post em outros formatos de arquivo (DEC-029): SVG (vetor,
 * editável no Figma/Illustrator), PDF (multi-página) e PSD (Photoshop —
 * imagem final + camadas de texto ocultas e editáveis). `?format=svg|pdf|psd`.
 * Renderiza na hora (não depende de aprovação nem grava nada em disco) — vale
 * para qualquer rascunho que já tenha conteúdo, em qualquer status.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const { format, style, slide } = querySchema.parse({
      format: searchParams.get("format") ?? undefined,
      style: searchParams.get("style") ?? undefined,
      slide: searchParams.get("slide") ?? undefined,
    });

    const detail = await getDraftDetail(id);
    if (!detail) {
      throw new AppError("Rascunho não encontrado.", 404, "DRAFT_NOT_FOUND");
    }

    const settings = await getEffectiveSettings(detail.brandId);
    const all = buildDraftSlides(detail, settings.categories, {
      ...postLookOf(settings),
      ...(style ? { styleOverride: style } : {}),
    });
    if (slide !== undefined && slide > all.length) {
      throw new AppError(
        `Slide ${slide} fora do intervalo (1–${all.length}).`,
        400,
        "SLIDE_OUT_OF_RANGE",
      );
    }
    const slides = slide !== undefined ? [all[slide - 1]!] : all;
    const postFormat = resolveFormat();

    const file = await buildExport(
      format as ExportFormat,
      slides,
      buildRendererFromSettings(settings),
      {
        format: postFormat,
        baseName: detail.draft.shortTitle,
        ...(slide !== undefined && all.length > 1
          ? { suffix: `slide ${slide}` }
          : {}),
      },
    );

    return new NextResponse(new Uint8Array(file.buffer), {
      headers: {
        "content-type": file.contentType,
        "content-disposition": `attachment; filename="${file.filename}"`,
        "x-export-files": String(slides.length),
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
