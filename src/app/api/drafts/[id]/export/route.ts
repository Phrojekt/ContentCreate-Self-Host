import { NextResponse } from "next/server";
import { z } from "zod";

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
  format: z.enum(["svg", "pdf", "psd"]),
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
    const { format } = querySchema.parse({
      format: searchParams.get("format") ?? undefined,
    });

    const detail = await getDraftDetail(id);
    if (!detail) {
      throw new AppError("Rascunho não encontrado.", 404, "DRAFT_NOT_FOUND");
    }

    const { categories } = await getEffectiveSettings();
    const slides = buildDraftSlides(detail, categories);
    const postFormat = resolveFormat();

    const file = await buildExport(
      format as ExportFormat,
      slides,
      await buildRendererFromSettings(),
      {
        format: postFormat,
        baseName: detail.draft.shortTitle,
      },
    );

    return new NextResponse(new Uint8Array(file.buffer), {
      headers: {
        "content-type": file.contentType,
        "content-disposition": `attachment; filename="${file.filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
