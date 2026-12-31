import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { memoryPatchSchema } from "@/lib/memory-rules";
import {
  deleteMemoryEntry,
  indexMemoryInBackground,
  updateMemoryEntry,
} from "@/services/memory";

type Context = { params: Promise<{ id: string }> };

/** Edita, fixa ou liga/desliga uma entrada de memória (UI-24, DEC-047). */
export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const patch = memoryPatchSchema.parse(await request.json());
    const { contentChanged } = await updateMemoryEntry(id, patch);
    if (contentChanged) indexMemoryInBackground();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Exclui a pedido do dono (DEC-047 revê a DEC-020: só a esteira nunca apaga). */
export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    await deleteMemoryEntry(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
