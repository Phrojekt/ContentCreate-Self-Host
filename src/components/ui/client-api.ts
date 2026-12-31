// Helper de chamadas às rotas internas a partir de Client Components.
// Só fala com rotas do próprio app (server-side) — nenhum segredo no cliente.

import { BRAND_HEADER } from "@/lib/brand";

/** Marca em que a tela foi aberta (DEC-048) — `data-brand-id` do AppShell. */
function screenBrand(): Record<string, string> {
  const id =
    typeof document === "undefined"
      ? undefined
      : document.querySelector<HTMLElement>("[data-brand-id]")?.dataset.brandId;
  return id ? { [BRAND_HEADER]: id } : {};
}

export async function callApi<T = unknown>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  // Arquivo (FormData): o navegador define o content-type com o boundary.
  const form = init.body instanceof FormData ? init.body : null;
  const res = await fetch(url, {
    method: init.method ?? "POST",
    headers: {
      ...screenBrand(),
      ...(init.body !== undefined && !form
        ? { "content-type": "application/json" }
        : {}),
    },
    body:
      form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? `Falha (HTTP ${res.status}).`);
  }
  return (await res.json().catch(() => ({}))) as T;
}

/** Ignora atalhos de teclado quando o foco está num campo de texto. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}
