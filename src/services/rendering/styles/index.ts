// Estilos visuais do post (DEC-030). Cada estilo é uma função pura
// `PostData + tema → árvore de layout`. "terminal" (o original) vive em
// `../template.ts` e é o fallback para estilo ausente/desconhecido.

import type { PostData, PostFormat, RenderTheme, TemplateStyle } from "@/types";
import { VARIANT_LABEL, type TemplateNode } from "../template-kit";
import { buildAurora } from "./aurora";
import { buildCartaz } from "./cartaz";
import { buildDidatico } from "./didatico";
import { buildEditorial } from "./editorial";
import { buildInfografico } from "./infografico";
import { buildManchete } from "./manchete";
import { buildJornal } from "./jornal";
import { buildMinimal } from "./minimal";
import { buildNoturno } from "./noturno";
import { buildPost } from "./post";
import { buildSuico } from "./suico";

type StyleBuilder = (
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
) => TemplateNode;

const BUILDERS: Partial<Record<TemplateStyle, StyleBuilder>> = {
  editorial: buildEditorial,
  manchete: buildManchete,
  didatico: buildDidatico,
  minimal: buildMinimal,
  aurora: buildAurora,
  jornal: buildJornal,
  post: buildPost,
  suico: buildSuico,
  noturno: buildNoturno,
  cartaz: buildCartaz,
  infografico: buildInfografico,
};

/** Árvore do estilo pedido, ou `null` para cair no terminal. */
export function buildStyledTemplate(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
): TemplateNode | null {
  const builder = data.style ? BUILDERS[data.style] : undefined;
  if (!builder) return null;
  const categoryLabel =
    theme.categoryLabel ?? VARIANT_LABEL[data.variant ?? "default"] ?? "IA";
  return builder(data, format, theme, categoryLabel);
}
