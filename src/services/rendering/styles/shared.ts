// Miolo dos arquétipos (contexto, número, comparação, citação, fechamento)
// parametrizado por paleta e tipografia — os estilos (DEC-030) trocam a
// "moldura" (capa, header, rodapé, decoração) e reaproveitam este miolo.

import type { PostData, PostFormat, SlideType } from "@/types";
import {
  box,
  clampText,
  fitComparisonValueSize,
  fitQuoteText,
  fitSlideText,
  fitStatValue,
  MONO,
  supportPhoto,
  text,
  visibleHashtags,
  weightFor,
  type TemplateNode,
} from "../template-kit";

/** Cores resolvidas de UM slide (o estilo decide de onde vêm). */
export interface Palette {
  bg: string;
  /** Texto principal ("voz humana"). */
  ink: string;
  /** Texto secundário. */
  muted: string;
  /** Destaque legível SOBRE `bg` (rótulos, números, aspas). */
  accent: string;
  /** Linhas finas e divisores. */
  line: string;
  /** Painéis internos (colunas da comparação). */
  surface: string;
}

export interface BodyOptions {
  /** Família dos valores (número, comparação): Mono = dado; Inter = editorial. */
  valueFamily: string;
  /** Família do rótulo (eyebrow). */
  labelFamily: string;
  /** Peso do gancho. */
  leadWeight: number;
  /** Escala do gancho/corpo (1 = régua padrão). */
  textScale: number;
  /** Largura útil do miolo (px). */
  innerWidth: number;
  /** Painéis da comparação com fundo `surface` (senão só o divisor). */
  comparisonPanels: boolean;
  /** Aspas da citação (o estilo editorial usa as tipográficas grandes). */
  quoteMark: string;
  /** `false` quando o estilo já desenha o rótulo do slide fora do miolo. */
  showEyebrow?: boolean;
  /** Família de display (gancho, citação). Ausente → Inter. */
  displayFamily?: string;
  /** Citação em itálico (só faz sentido com a serifada). */
  quoteItalic?: boolean;
}

export function eyebrowNode(
  label: string,
  p: Palette,
  o: BodyOptions,
  color = p.accent,
): TemplateNode {
  return text(clampText(label, 40), {
    fontFamily: o.labelFamily,
    fontSize: 22,
    fontWeight: o.labelFamily === MONO ? 500 : 700,
    letterSpacing: 2,
    textTransform: "uppercase",
    color,
  });
}

/** Rótulo de fábrica por arquétipo quando o slide não trouxe `eyebrow`. */
const DEFAULT_EYEBROW: Partial<Record<SlideType, string>> = {
  stat: "O NÚMERO",
  comparison: "COMPARAÇÃO",
  quote: "O QUE DISSERAM",
  closing: "E AGORA?",
};

export function eyebrowFor(data: PostData, archetype: SlideType): string {
  return data.eyebrow?.trim() || DEFAULT_EYEBROW[archetype] || "";
}

/**
 * Miolo de um slide de corpo. Devolve `fill: true` quando o miolo deve ser
 * centralizado no espaço livre (número, comparação, citação) e `false`
 * quando ancora no topo com respiro antes do rodapé (contexto, fechamento).
 * O nó não se estica: quem centraliza é o estilo (junto com seus selos).
 */
export function archetypeBody(
  data: PostData,
  archetype: SlideType,
  format: PostFormat,
  p: Palette,
  o: BodyOptions,
): { node: TemplateNode; fill: boolean } {
  const eyebrow = o.showEyebrow === false ? "" : eyebrowFor(data, archetype);

  if (archetype === "stat" && data.stat) {
    const { text: valueText, fontSize } = fitStatValue(data.stat.value, format);
    const support = data.stat.supporting?.trim()
      ? data.stat.supporting
      : (data.body ?? "");
    const children: TemplateNode[] = [];
    if (eyebrow) children.push(eyebrowNode(eyebrow, p, o));
    children.push(
      text(valueText, {
        fontFamily: o.valueFamily,
        fontSize:
          o.valueFamily === MONO ? fontSize : Math.round(fontSize * 1.05),
        fontWeight: weightFor(o.valueFamily, 800),
        lineHeight: 1,
        letterSpacing: o.valueFamily === MONO ? 0 : -4,
        color: p.accent,
      }),
      text(clampText(data.stat.label, 110), {
        fontSize: 38,
        fontWeight: 700,
        lineHeight: 1.25,
        color: p.ink,
        maxWidth: o.innerWidth,
      }),
    );
    if (support.trim()) {
      children.push(
        text(clampText(support, 240), {
          fontSize: 28,
          fontWeight: 400,
          lineHeight: 1.5,
          color: p.muted,
          maxWidth: o.innerWidth,
        }),
      );
    }
    return {
      fill: true,
      node: box({ flexDirection: "column", gap: 22 }, children),
    };
  }

  if (archetype === "comparison" && data.comparison) {
    const cmp = data.comparison;
    const valueSize = fitComparisonValueSize(cmp.leftValue, cmp.rightValue);
    const column = (
      label: string,
      value: string,
      detail: string | undefined,
      highlight: boolean,
    ): TemplateNode => {
      const kids: TemplateNode[] = [
        text(clampText(label, 26), {
          fontFamily: o.labelFamily,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: 2,
          textTransform: "uppercase",
          color: highlight ? p.accent : p.muted,
        }),
        text(clampText(value, 40), {
          fontFamily: o.valueFamily,
          fontSize: valueSize,
          fontWeight: weightFor(o.valueFamily, 800),
          lineHeight: 1.05,
          color: highlight ? p.accent : p.ink,
        }),
      ];
      if (detail?.trim()) {
        kids.push(
          text(clampText(detail, 110), {
            fontSize: 27,
            fontWeight: 400,
            lineHeight: 1.45,
            color: p.muted,
          }),
        );
      }
      return box(
        {
          flexDirection: "column",
          flex: 1,
          gap: 16,
          padding: 36,
          ...(o.comparisonPanels
            ? {
                backgroundColor: p.surface,
                borderRadius: 24,
                ...(highlight ? { border: `3px solid ${p.accent}` } : {}),
              }
            : {}),
        },
        kids,
      );
    };
    const children: TemplateNode[] = [];
    if (eyebrow) children.push(eyebrowNode(eyebrow, p, o));
    if (data.lead?.trim()) {
      children.push(
        text(clampText(data.lead, 70), {
          fontSize: 44,
          fontFamily: o.displayFamily ?? "Inter",
          fontWeight: weightFor(o.displayFamily ?? "Inter", o.leadWeight),
          lineHeight: 1.2,
          color: p.ink,
        }),
      );
    }
    children.push(
      box(
        {
          alignItems: "stretch",
          gap: o.comparisonPanels ? 20 : 0,
          marginTop: 12,
        },
        [
          column(cmp.leftLabel, cmp.leftValue, cmp.leftDetail, false),
          ...(o.comparisonPanels
            ? []
            : [
                box({
                  width: 2,
                  alignSelf: "stretch",
                  backgroundColor: p.line,
                }),
              ]),
          column(cmp.rightLabel, cmp.rightValue, cmp.rightDetail, true),
        ],
      ),
    );
    return {
      fill: true,
      node: box({ flexDirection: "column", gap: 20 }, children),
    };
  }

  if (archetype === "quote" && data.quote) {
    const { text: quoteText, fontSize } = fitQuoteText(data.quote.text);
    const children: TemplateNode[] = [];
    if (eyebrow) children.push(eyebrowNode(eyebrow, p, o));
    children.push(
      text(o.quoteMark, {
        fontSize: 150,
        fontFamily: o.displayFamily ?? "Inter",
        fontWeight: weightFor(o.displayFamily ?? "Inter", 800),
        lineHeight: 0.8,
        marginTop: 20,
        color: p.accent,
      }),
      text(quoteText, {
        fontSize,
        fontFamily: o.displayFamily ?? "Inter",
        fontWeight: weightFor(o.displayFamily ?? "Inter", 600),
        ...(o.quoteItalic ? { fontStyle: "italic" } : {}),
        lineHeight: 1.32,
        letterSpacing: -0.5,
        color: p.ink,
        maxWidth: o.innerWidth,
      }),
      box({ alignItems: "center", gap: 18, marginTop: 28 }, [
        box({ width: 48, height: 3, backgroundColor: p.accent }),
        box({ flexDirection: "column", gap: 4 }, [
          text(clampText(data.quote.author, 48), {
            fontSize: 28,
            fontWeight: 700,
            color: p.ink,
          }),
          text(clampText(data.quote.role, 80), {
            fontSize: 24,
            fontWeight: 400,
            color: p.muted,
          }),
        ]),
      ]),
    );
    return {
      fill: true,
      node: box({ flexDirection: "column", gap: 16 }, children),
    };
  }

  // Contexto e fechamento: rótulo + gancho + parágrafo.
  const photo =
    archetype === "context" && data.supportImageUrl
      ? data.supportImageUrl
      : undefined;
  const fitted = fitSlideText(data.lead ?? "", data.body ?? "", {
    withPhoto: Boolean(photo),
    format,
    width: o.innerWidth,
    scale: o.textScale,
  });
  const leadSize = fitted.leadSize;
  const bodySize = fitted.bodySize;
  const children: TemplateNode[] = [];
  if (photo && !fitted.dropPhoto) {
    children.push(supportPhoto(photo, o.innerWidth, format));
  }
  if (eyebrow) children.push(eyebrowNode(eyebrow, p, o));
  if (fitted.leadText) {
    children.push(
      text(fitted.leadText, {
        fontSize: leadSize,
        fontFamily: o.displayFamily ?? "Inter",
        fontWeight: weightFor(o.displayFamily ?? "Inter", o.leadWeight),
        lineHeight: 1.15,
        letterSpacing: -1,
        color: p.ink,
        maxWidth: o.innerWidth,
      }),
    );
  }
  children.push(
    text(fitted.bodyText, {
      fontSize: bodySize,
      fontWeight: 400,
      lineHeight: 1.5,
      color: fitted.leadText ? p.muted : p.ink,
      maxWidth: o.innerWidth,
    }),
  );
  return {
    fill: false,
    node: box(
      { flexDirection: "column", gap: photo && !fitted.dropPhoto ? 20 : 26 },
      children,
    ),
  };
}

/** Linha de hashtags (só último slide). `filled` = pílulas; senão contorno. */
export function hashtagRow(
  data: PostData,
  p: Palette,
  o: { family: string; filled: boolean; fillColor?: string; fillInk?: string },
): TemplateNode | null {
  const tags = visibleHashtags(data);
  if (tags.length === 0) return null;
  return box(
    { flexWrap: "wrap", gap: 12 },
    tags.map((tag) =>
      box(
        {
          paddingTop: 8,
          paddingBottom: 8,
          paddingLeft: 18,
          paddingRight: 18,
          borderRadius: o.filled ? 999 : 6,
          ...(o.filled
            ? { backgroundColor: o.fillColor ?? p.surface }
            : { border: `2px solid ${p.accent}` }),
        },
        [
          text(tag, {
            fontFamily: o.family,
            fontSize: 22,
            fontWeight: o.family === MONO ? 500 : 600,
            color: o.filled ? (o.fillInk ?? p.ink) : p.accent,
          }),
        ],
      ),
    ),
  );
}
