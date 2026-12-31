import { NextResponse } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { memoryCreateSchema } from "@/lib/memory-rules";
import { requestBrandId } from "@/services/brands/current-brand";
import {
  createMemoryEntry,
  indexMemoryInBackground,
  listMemoryEntries,
} from "@/services/memory";

const querySchema = z.object({
  source: z
    .enum(["MANUAL", "FEEDBACK_APPROVED", "FEEDBACK_REJECTED"])
    .optional(),
  active: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

/** Lista a Memória (UI-24) — sem a coluna `embedding`. */
export async function GET(request: Request) {
  try {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const q = querySchema.parse(params);
    const entries = await listMemoryEntries(await requestBrandId(request), {
      ...(q.source ? { source: q.source } : {}),
      ...(q.active ? { active: q.active === "true" } : {}),
      ...(q.limit ? { limit: q.limit } : {}),
    });
    return NextResponse.json({ entries });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Cria uma regra ou exemplo do dono (DEC-047). */
export async function POST(request: Request) {
  try {
    const id = await createMemoryEntry(
      await requestBrandId(request),
      memoryCreateSchema.parse(await request.json()),
    );
    indexMemoryInBackground();
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
