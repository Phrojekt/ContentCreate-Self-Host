import { NextResponse } from "next/server";

import { readGenerated } from "@/services/imagery/generated-store";

/** Serve uma ilustração gerada (DEC-042). Só nomes `[a-f0-9]{16}.jpg`. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> },
) {
  const { file } = await context.params;
  const data = await readGenerated(file);
  if (!data) return new NextResponse("não encontrada", { status: 404 });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "content-type": "image/jpeg",
      // O nome é o hash do conteúdo: imutável.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
