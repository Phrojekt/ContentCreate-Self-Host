import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/errors";
import { requestBrandId } from "@/services/brands/current-brand";
import { runPipelineOnce } from "@/services/orchestration";

/** Dispara manualmente uma rodada da esteira da marca aberta (com notificação). */
export async function POST(request: Request) {
  try {
    const outcome = await runPipelineOnce(await requestBrandId(request));
    return NextResponse.json({ ok: outcome.ok, outcome });
  } catch (error) {
    return toErrorResponse(error);
  }
}
