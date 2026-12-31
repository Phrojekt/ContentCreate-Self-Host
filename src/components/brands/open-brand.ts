import { BRAND_COOKIE } from "@/lib/brand";

/** Guarda qual marca está aberta neste navegador (só preferência). */
export function rememberBrand(id: string): void {
  document.cookie = `${BRAND_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Abre outra marca. A página é recarregada por inteiro: nenhum texto digitado
 * ou lista da marca anterior pode sobrar na tela da nova.
 */
export function openBrand(id: string, path = window.location.pathname): void {
  rememberBrand(id);
  // O editor é de um rascunho da marca anterior.
  window.location.assign(/^\/revisao\/./.test(path) ? "/revisao" : path);
}
