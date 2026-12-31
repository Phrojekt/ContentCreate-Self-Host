// Marca dos scripts de linha de comando (DEC-048).
//
//   --marca <id>   roda para essa marca; sem isso, a marca de fábrica
//
// Um id que não existe para o script mostrando as marcas cadastradas.

import type { BrandSummary } from "../src/lib/brand";

/** Id pedido em `--marca`, ou `undefined` se a opção não foi usada. */
export async function brandFromArgs(): Promise<string | undefined> {
  const at = process.argv.indexOf("--marca");
  if (at < 0) return undefined;
  const { listBrands } = await import("../src/services/brands/brand-store.js");
  const wanted = process.argv[at + 1];
  const brands: BrandSummary[] = await listBrands();
  if (wanted && brands.some((b) => b.id === wanted)) return wanted;
  const list = brands
    .map((b) => `  ${b.id}  ${b.name}${b.archived ? " (arquivada)" : ""}`)
    .join("\n");
  throw new Error(
    `${wanted ? `não existe a marca "${wanted}"` : "faltou o id depois de --marca"}. Marcas:\n${list}`,
  );
}

/** Marca de `--marca`, ou a de fábrica. */
export async function brandFromArgsOrDefault(): Promise<string> {
  const { DEFAULT_BRAND_ID } = await import("../src/lib/brand.js");
  return (await brandFromArgs()) ?? DEFAULT_BRAND_ID;
}
