// Qual marca está aberta. Só para telas e rotas da marca como um todo: tudo que
// parte de um rascunho usa a marca DELE (`detail.brandId`), nunca o cookie.
import { cookies } from "next/headers";
import { cache } from "react";

import { BRAND_COOKIE, BRAND_HEADER } from "@/lib/brand";
import { assertActiveBrand, resolveBrandId } from "./brand-store";

/** Marca aberta, em Server Components (uma consulta por requisição). */
export const currentBrandId = cache(
  async (): Promise<string> =>
    resolveBrandId((await cookies()).get(BRAND_COOKIE)?.value),
);

/**
 * Marca do pedido, em rotas. O cabeçalho diz em que marca a tela foi aberta e
 * precisa valer: cair em outra marca gravaria no lugar errado. O cookie é só
 * preferência, então um valor velho cai na marca padrão.
 */
export async function requestBrandId(request: Request): Promise<string> {
  const fromScreen = request.headers.get(BRAND_HEADER);
  if (fromScreen) {
    await assertActiveBrand(fromScreen);
    return fromScreen;
  }
  return resolveBrandId(readCookie(request.headers.get("cookie")));
}

function readCookie(header: string | null): string | null {
  for (const part of (header ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === BRAND_COOKIE && value) return value;
  }
  return null;
}
