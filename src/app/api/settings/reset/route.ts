import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { requestBrandId } from "@/services/brands/current-brand";
import { resetSettings } from "@/services/settings/settings-store";

/** Restaura o padrão da marca (`config/` na de fábrica) — DEC-027/DEC-048. */
export async function POST(request: Request) {
  try {
    const settings = await resetSettings(await requestBrandId(request));
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    return toErrorResponse(error);
  }
}
