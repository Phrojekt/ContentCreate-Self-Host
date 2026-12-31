import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { settingsPatchSchema } from "@/lib/settings-schema";
import { requestBrandId } from "@/services/brands/current-brand";
import {
  getEffectiveSettings,
  saveSettings,
} from "@/services/settings/settings-store";

/** Configuração efetiva (DEC-027). Nada aqui é segredo. */
export async function GET(request: Request) {
  try {
    const settings = await getEffectiveSettings(await requestBrandId(request));
    return NextResponse.json({ settings });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Salva uma ou mais seções (profile, colors, keywords, feeds). */
export async function PATCH(request: Request) {
  try {
    const patch = settingsPatchSchema.parse(await request.json());
    const settings = await saveSettings(await requestBrandId(request), patch);
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    return toErrorResponse(error);
  }
}
