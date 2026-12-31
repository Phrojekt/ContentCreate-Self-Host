import { NextResponse } from "next/server";

import { UPLOAD_MAX_BYTES } from "@/constants/rendering";
import { AppError, toErrorResponse } from "@/lib/errors";
import { buildDraftImageDeps, uploadDraftImage } from "@/services/imagery";

/** Recebe uma foto do computador e a soma ao rascunho (DEC-047). */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    // Barra antes de ler o corpo inteiro (folga para o envelope do formulário).
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > UPLOAD_MAX_BYTES + 64 * 1024) {
      throw new AppError("Arquivo grande demais.", 413, "IMAGE_TOO_LARGE");
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      throw new AppError("Nenhum arquivo enviado.", 400, "VALIDATION_ERROR");
    }
    const result = await uploadDraftImage(
      id,
      new Uint8Array(await file.arrayBuffer()),
      buildDraftImageDeps(),
      form?.get("target") === "gallery" ? "gallery" : "cover",
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return toErrorResponse(error);
  }
}
