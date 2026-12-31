import { NextResponse } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { setBrandArchived } from "@/services/brands/brand-store";

const bodySchema = z.object({ archived: z.boolean() });

/** Arquiva ou reativa uma marca (DEC-048). Nada dela é apagado. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const { archived } = bodySchema.parse(await request.json());
    await setBrandArchived(id, archived);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
