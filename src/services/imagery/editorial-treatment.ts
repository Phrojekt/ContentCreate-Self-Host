// Tratamento editorial da foto de banco (DEC-043) — a "base editável": a foto
// original entra, sai uma versão com a mesma linguagem visual em todos os posts.
//   natural: correção leve (cor um pouco contida, contraste firme) — padrão.
//   mono:    preto e branco com leve tom frio, estilo jornal impresso.
// Mantém a proporção (o template decide o recorte) e limita a 1600px.

import sharp from "sharp";

export type StockTreatment = "natural" | "mono";

export const STOCK_MAX_SIDE = 1600;

export async function editorialTreatment(
  raw: Buffer,
  mode: StockTreatment = "natural",
): Promise<{ data: Buffer; width: number; height: number } | null> {
  try {
    let img = sharp(raw, { failOn: "error" })
      .rotate()
      .resize(STOCK_MAX_SIDE, STOCK_MAX_SIDE, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" });
    img =
      mode === "mono"
        ? img.grayscale().linear(1.08, -8).tint("#dfe4ee")
        : img.modulate({ saturation: 0.88 }).linear(1.05, -5);
    const { data, info } = await img
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}
