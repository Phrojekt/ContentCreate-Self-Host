import { NextResponse } from "next/server";
import { z } from "zod";

import { toErrorResponse } from "@/lib/errors";
import { requestBrandId } from "@/services/brands/current-brand";
import {
  indexMemoryInBackground,
  restoreFactoryMemory,
  setFactoryActive,
} from "@/services/memory";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["enable", "disable"]),
    kind: z.enum(["PROCEDURAL", "EPISODIC"]).optional(),
  }),
  z.object({ action: z.literal("restore") }),
]);

/** Regras e exemplos de fábrica (`config/`) em bloco (DEC-047). */
export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const brandId = await requestBrandId(request);
    if (body.action === "restore") {
      await restoreFactoryMemory(brandId);
      indexMemoryInBackground();
      return NextResponse.json({ ok: true });
    }
    const count = await setFactoryActive(
      brandId,
      body.action === "enable",
      body.kind,
    );
    return NextResponse.json({ ok: true, count });
  } catch (error) {
    return toErrorResponse(error);
  }
}
