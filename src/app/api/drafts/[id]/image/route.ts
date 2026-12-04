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

const postSchema = z.object({
  /** Banco de imagens (foto real) ou IA local. Ausente → segue IMAGE_SOURCE. */
  mode: z.enum(["stock", "generated"]).optional(),
  /** O que procurar/desenhar. Vazio → assunto da notícia. */
  prompt: z.string().trim().max(300).optional(),
  /** `cover` troca a capa; `gallery` só acrescenta opções. */
  target: z.enum(["cover", "gallery"]).optional(),
});

/**
 * Busca/gera imagens próprias NOVAS e soma às do rascunho (não apaga as
 * anteriores). Pode levar até 2 minutos (IA local: ~30 s por imagem).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const raw: unknown = await request.json().catch(() => ({}));
    const body = postSchema.parse(raw ?? {});
    const result = await regenerateDraftImage(id, buildDraftImageDeps(), {
      ...(body.mode ? { mode: body.mode } : {}),
      ...(body.prompt ? { prompt: body.prompt } : {}),
      ...(body.target ? { target: body.target } : {}),
    });
    return NextResponse.json({ ok: true, ...result });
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
