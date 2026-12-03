import { NextResponse } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import {
  buildDraftImageDeps,
  listDraftImageOptions,
  setDraftImage,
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

const putSchema = z.object({
  url: z.string().trim().url().max(2048).nullable(),
});

/** Define (`url`) ou remove (`null`) a foto da capa — revalida no servidor. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { url } = putSchema.parse(await request.json());
    const chosen = await setDraftImage(id, url, buildDraftImageDeps());
    return NextResponse.json({ ok: true, chosen });
  } catch (error) {
    return toErrorResponse(error);
  }
}
