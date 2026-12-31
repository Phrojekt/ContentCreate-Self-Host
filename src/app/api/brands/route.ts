import { NextResponse } from "next/server";

import { brandCreateSchema } from "@/lib/brand";
import { toErrorResponse } from "@/lib/errors";
import { createBrand, listBrands } from "@/services/brands/brand-store";

/** Marcas cadastradas, com a fila de cada uma (DEC-048). */
export async function GET() {
  try {
    return NextResponse.json({ brands: await listBrands() });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** Cria uma marca. Abri-la é escolha da tela (cookie `cc_brand`). */
export async function POST(request: Request) {
  try {
    const input = brandCreateSchema.parse(await request.json());
    return NextResponse.json({ ok: true, id: await createBrand(input) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
