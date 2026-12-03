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

/** Fotos válidas da matéria para trocar a capa (DEC-034). Relê a página. */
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
  z.object({ url: z.string().trim().url().max(2048).nullable() }),
  z.object({ support: z.boolean() }),
]);

/** Gera uma nova ilustração por IA (DEC-042). Pode levar de 1 a 2 minutos. */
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

/** Define (`url`) ou remove (`null`) a foto da capa — revalida no servidor. */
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
