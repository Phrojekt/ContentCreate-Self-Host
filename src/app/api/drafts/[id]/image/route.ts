import { NextResponse } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import {
  buildDraftImageDeps,
  listDraftImageOptions,
  regenerateDraftImage,
  setDraftImage,
  setDraftSupportPhotos,
} from "@/services/imagery";

/** Imagens PRÓPRIAS do rascunho para trocar a capa (DEC-045) — nunca fotos do portal. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await listDraftImageOptions(id, buildDraftImageDeps());
    return NextResponse.json(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}

const putSchema = z.union([
  // Só aceita imagens próprias do rascunho (validado no serviço); `null` remove a foto.
  z.object({ url: z.string().trim().max(2048).nullable() }),
  z.object({ support: z.boolean() }),
]);

/** Busca uma nova imagem própria (banco de imagens ou IA). Pode levar até 2 minutos. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const chosen = await regenerateDraftImage(id, buildDraftImageDeps());
    return NextResponse.json({ ok: true, chosen });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Define a capa entre as imagens próprias (`url`) ou remove a foto (`null`). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = putSchema.parse(await request.json());
    const deps = buildDraftImageDeps();
    if ("support" in body) {
      await setDraftSupportPhotos(id, body.support, deps);
      return NextResponse.json({ ok: true });
    }
    const chosen = await setDraftImage(id, body.url, deps);
    return NextResponse.json({ ok: true, chosen });
  } catch (error) {
    return toErrorResponse(error);
  }
}
