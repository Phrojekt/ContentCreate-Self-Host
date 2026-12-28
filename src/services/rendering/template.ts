import { DIMENSIONS } from "@/constants/rendering";
import type {
  PostData,
  PostFormat,
  RenderTheme,
  TemplateVariant,
} from "@/types";
import { buildStyledTemplate } from "./styles";
import {
  box,
  clampText,
  fitComparisonValueSize,
  fitQuoteText,
  fitSlideText,
  fitStatValue,
  fitTitle,
  MONO,
  supportPhoto,
  pad2,
  resolveArchetype,
  text,
  VARIANT_LABEL,
  type TemplateNode,
} from "./template-kit";

export type { RenderTheme };
export type { FittedSlideText, TemplateNode } from "./template-kit";
export {
  fitComparisonValueSize,
  fitQuoteText,
  fitSlideText,
  fitStatValue,
  fitTitle,
} from "./template-kit";

/** Estilo compartilhado do eyebrow (rótulo Mono uppercase de cada slide). */
function eyebrowStyle(colors: RenderTheme["colors"]): Record<string, unknown> {
  return {
    fontFamily: MONO,
    fontSize: 22,
    fontWeight: 500,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: colors.muted,
  };
}

/**
 * Monta a árvore de layout do slide (função pura). Despacha pelo estilo visual
 * (`data.style`, DEC-030): "terminal" (padrão, abaixo) ou um dos estilos de
 * `./styles`. Estilo desconhecido/ausente → terminal (layout nunca quebra).
 */
export function buildTemplate(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
): TemplateNode {
  return (
    buildStyledTemplate(data, format, theme) ??
    buildTerminalTemplate(data, format, theme)
  );
}

/**
 * Monta a árvore de layout do slide a partir de `PostData` + tema (função pura).
 *
 * Identidade "terminal editorial de dados" (docs/brand-guide-carrossel.md,
 * DEC-015/DEC-016; preview em docs/carrossel-visual-preview.dc.html):
 *
 * - Anatomia comum (sec 5): cantos de mira em accent nos cantos superior-
 *   esquerdo e inferior-direito; hairline superior com traço accent; header
 *   com marca + `[ CATEGORIA ]` em Mono e contador `01/06`; rodapé com
 *   `FONTE — X` + data em Mono; `ARRASTAR →` nos slides que não são o último.
 * - 6 arquétipos (sec 6): capa, contexto, estatística, comparação, citação e
 *   fechamento — cada um com layout próprio, escolhido por `slideType`.
 * - Tipografia dupla (sec 4): Inter para "voz humana" (manchete, gancho,
 *   corpo, citação), JetBrains Mono para "dado/sistema" (rótulos, contador,
 *   números, fonte/data, hashtags).
 * - Robustez: todo texto passa por fit/clamp (título de 4 ou 40 palavras não
 *   quebra); imagem de fundo ausente/ruim → fundo sólido; arquétipo sem os
 *   dados dedicados → cai para contexto.
 */
function buildTerminalTemplate(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const { colors } = theme;
  const hasImage = Boolean(data.backgroundImageUrl);
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const variantKey = (data.variant ?? "default") as TemplateVariant;
  const categoryLabel =
    theme.categoryLabel ?? VARIANT_LABEL[variantKey] ?? "IA";
  const archetype = resolveArchetype(data);
  const topGap = format === "portrait" ? 90 : 56;

  // ---------------------------------------------------------------- camadas
  const layers: TemplateNode[] = [];

  if (hasImage) {
    layers.push({
      type: "img",
      props: {
        src: data.backgroundImageUrl,
        style: {
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          objectFit: "cover",
        },
      },
    });
    layers.push(
      box({
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        backgroundColor: colors.overlay,
      }),
    );
  }

  // Cantos de mira (sec 5.1) — vocabulário de instrumento de precisão, no
  // lugar dos anéis decorativos genéricos. Sempre acima da imagem/véu.
  layers.push(
    box({
      position: "absolute",
      top: 40,
      left: 40,
      width: 20,
      height: 20,
      borderTop: `2px solid ${colors.accent}`,
      borderLeft: `2px solid ${colors.accent}`,
    }),
    box({
      position: "absolute",
      bottom: 40,
      right: 40,
      width: 20,
      height: 20,
      borderBottom: `2px solid ${colors.accent}`,
      borderRight: `2px solid ${colors.accent}`,
    }),
    // Hairline superior (sec 5.2) + traço curto accent alinhado à esquerda.
    box({
      position: "absolute",
      top: 64,
      left: 0,
      width,
      height: 1,
      backgroundColor: colors.grid,
    }),
    box({
      position: "absolute",
      top: 60,
      left: 80,
      width: 48,
      height: 3,
      backgroundColor: colors.accent,
    }),
  );

  // ----------------------------------------------------------------- header
  const brandGroup = box({ flexDirection: "column", gap: 14 }, [
    text(theme.brand, {
      fontFamily: MONO,
      fontSize: 26,
      fontWeight: 700,
      letterSpacing: 5,
      textTransform: "uppercase",
      color: colors.muted,
    }),
    text(`[ ${categoryLabel} ]`, {
      fontFamily: MONO,
      fontSize: 22,
      fontWeight: 500,
      letterSpacing: 2,
      color: colors.accent,
    }),
  ]);

  const headerChildren: TemplateNode[] = [brandGroup];
  if (position) {
    headerChildren.push(
      text(`${pad2(position.index)}/${pad2(position.total)}`, {
        fontFamily: MONO,
        fontSize: 26,
        fontWeight: 700,
        color: colors.muted,
      }),
    );
  }

  const header = box(
    { alignItems: "flex-start", justifyContent: "space-between" },
    headerChildren,
  );

  // ------------------------------------------------------------------ miolo
  // `fill: true` → o miolo ocupa o espaço restante e centraliza (stat, quote,
  // comparison). `fill: false` → ancorado logo abaixo do header, com um spacer
  // empurrando o rodapé (cover, context, closing) — padrão editorial.
  let middle: TemplateNode;
  let fill = false;

  if (archetype === "stat" && data.stat) {
    const { text: valueText, fontSize: valueSize } = fitStatValue(
      data.stat.value,
      format,
    );
    const support = data.stat.supporting?.trim()
      ? data.stat.supporting
      : (data.body ?? "");

    const children: TemplateNode[] = [
      text(clampText(data.eyebrow ?? "O NÚMERO", 40), eyebrowStyle(colors)),
      text(valueText, {
        fontFamily: MONO,
        fontSize: valueSize,
        fontWeight: 700,
        lineHeight: 1,
        color: colors.accent,
      }),
      text(clampText(data.stat.label, 110), {
        fontSize: 36,
        fontWeight: 600,
        lineHeight: 1.25,
        color: colors.title,
        maxWidth: width - 320,
      }),
    ];
    if (support.trim()) {
      children.push(
        text(clampText(support, 220), {
          fontSize: 26,
          fontWeight: 400,
          lineHeight: 1.45,
          color: colors.muted,
          maxWidth: width - 280,
        }),
      );
    }

    fill = true;
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center", gap: 20 },
      children,
    );
  } else if (archetype === "comparison" && data.comparison) {
    const cmp = data.comparison;
    const valueSize = fitComparisonValueSize(cmp.leftValue, cmp.rightValue);

    const column = (
      label: string,
      value: string,
      detail: string | undefined,
      accentSide: boolean,
      side: "left" | "right",
    ): TemplateNode => {
      const children: TemplateNode[] = [
        text(clampText(label, 26), {
          fontFamily: MONO,
          fontSize: 24,
          fontWeight: 500,
          letterSpacing: 2,
          textTransform: "uppercase",
          color: accentSide ? colors.accent : colors.muted,
        }),
        text(clampText(value, 40), {
          fontFamily: MONO,
          fontSize: valueSize,
          fontWeight: 700,
          lineHeight: 1.05,
          color: accentSide ? colors.accent : colors.title,
        }),
      ];
      if (detail?.trim()) {
        children.push(
          text(clampText(detail, 110), {
            fontSize: 28,
            fontWeight: 400,
            lineHeight: 1.4,
            color: colors.muted,
          }),
        );
      }
      return box(
        {
          flexDirection: "column",
          flex: 1,
          gap: 16,
          ...(side === "left" ? { paddingRight: 50 } : { paddingLeft: 50 }),
        },
        children,
      );
    };

    fill = true;
    middle = box({ flexDirection: "column", flex: 1 }, [
      text(clampText(data.eyebrow ?? "COMPARAÇÃO", 40), {
        ...eyebrowStyle(colors),
        marginTop: topGap,
      }),
      box({ flex: 1, alignItems: "center", marginTop: 20 }, [
        column(cmp.leftLabel, cmp.leftValue, cmp.leftDetail, false, "left"),
        box({ width: 1, alignSelf: "stretch", backgroundColor: colors.grid }),
        column(cmp.rightLabel, cmp.rightValue, cmp.rightDetail, true, "right"),
      ]),
    ]);
  } else if (archetype === "quote" && data.quote) {
    const { text: quoteText, fontSize: quoteSize } = fitQuoteText(
      data.quote.text,
    );

    fill = true;
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center", gap: 12 },
      [
        text("“", {
          fontSize: 140,
          fontWeight: 800,
          lineHeight: 1,
          color: colors.accent,
          opacity: 0.9,
        }),
        text(quoteText, {
          fontSize: quoteSize,
          fontWeight: 400,
          lineHeight: 1.35,
          color: colors.title,
          maxWidth: width - 200,
        }),
        box({
          width: 48,
          height: 2,
          backgroundColor: colors.grid,
          marginTop: 32,
          marginBottom: 20,
        }),
        text(clampText(data.quote.author, 48), {
          fontFamily: MONO,
          fontSize: 26,
          fontWeight: 700,
          textTransform: "uppercase",
          color: colors.title,
        }),
        text(clampText(data.quote.role, 80), {
          fontSize: 24,
          fontWeight: 400,
          color: colors.muted,
        }),
      ],
    );
  } else if (archetype === "context" || archetype === "closing") {
    const photo =
      archetype === "context" && data.supportImageUrl
        ? data.supportImageUrl
        : undefined;
    const { leadText, leadSize, bodyText, bodySize, dropPhoto } = fitSlideText(
      data.lead ?? "",
      data.body ?? "",
      { withPhoto: Boolean(photo), format, width: width - 160 - 46 - 28 },
    );

    const textChildren: TemplateNode[] = [];
    // Foto de apoio (DEC-037): largura do miolo menos régua do índice e gap.
    if (photo && !dropPhoto) {
      textChildren.push(supportPhoto(photo, width - 160 - 46 - 28, format));
    }
    const eyebrow =
      data.eyebrow ?? (archetype === "closing" ? "E AGORA?" : undefined);
    if (eyebrow?.trim()) {
      textChildren.push(text(clampText(eyebrow, 40), eyebrowStyle(colors)));
    }
    if (leadText) {
      textChildren.push(
        text(leadText, {
          fontSize: leadSize,
          fontWeight: 700,
          lineHeight: 1.2,
          color: colors.title,
        }),
      );
    }
    textChildren.push(
      text(bodyText, {
        fontSize: bodySize,
        fontWeight: 400,
        lineHeight: 1.5,
        color: leadText ? colors.muted : colors.title,
      }),
    );

    const textColumn = box(
      { flexDirection: "column", gap: 24, flex: 1 },
      textChildren,
    );

    // Índice na margem esquerda (sec 6.2): marca pequena em Mono sobre uma
    // régua vertical — substitui o número gigante translúcido do layout velho.
    // O fechamento não leva a régua (é a síntese, não um passo da sequência).
    const rowChildren: TemplateNode[] = [];
    if (archetype === "context" && position) {
      rowChildren.push(
        box({ flexDirection: "column", width: 46, flexShrink: 0, gap: 12 }, [
          text(pad2(position.index), {
            fontFamily: MONO,
            fontSize: 22,
            fontWeight: 500,
            color: colors.accent,
          }),
          box({ width: 2, flex: 1, backgroundColor: colors.grid }),
        ]),
      );
    }
    rowChildren.push(textColumn);

    middle = box({ gap: 28, maxWidth: width - 160 }, rowChildren);
  } else {
    // Capa (sec 6.1): manchete Inter 800 + teaser (a implicação, 1 frase).
    const { text: titleText, fontSize: titleSize } = fitTitle(data.shortTitle);
    const coverChildren: TemplateNode[] = [
      text(titleText, {
        fontSize: titleSize,
        fontWeight: 800,
        lineHeight: 1.12,
        color: colors.title,
      }),
    ];

    if (data.teaser && data.teaser.length > 30) {
      coverChildren.push(
        box({
          width: 64,
          height: 3,
          backgroundColor: colors.accent,
          marginTop: 32,
          marginBottom: 24,
          opacity: 0.8,
        }),
        text(clampText(data.teaser, 200), {
          fontSize: 32,
          fontWeight: 400,
          lineHeight: 1.5,
          color: colors.muted,
        }),
      );
    }

    middle = box(
      { flexDirection: "column", maxWidth: width - 160 },
      coverChildren,
    );
  }

  // ----------------------------------------------------------------- rodapé
  const footerChildren: TemplateNode[] = [];

  // `ARRASTAR »` (sec 5.4) nos slides que não são o último. Guillemet no lugar
  // da seta U+2192 do preview: o glifo → não existe no subset latino das fontes
  // e renderizaria tofu, quebrando a marca de precisão.
  if (position && !isLast) {
    footerChildren.push(
      box({ justifyContent: "flex-end", marginBottom: 20 }, [
        text("ARRASTAR »", {
          fontFamily: MONO,
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: 2,
          color: colors.accent,
        }),
      ]),
    );
  }

  // Chips de hashtag (sec 5.5) — só no último slide, contorno accent sem
  // preenchimento: lê como "tag de sistema", não pílula genérica.
  const visibleHashtags = (data.hashtags ?? [])
    .slice(0, 5)
    .map((h) => (h.startsWith("#") ? h : `#${h}`));
  if (isLast && visibleHashtags.length > 0) {
    footerChildren.push(
      box(
        { flexWrap: "wrap", gap: 12, marginBottom: 24 },
        visibleHashtags.map((tag) =>
          box(
            {
              border: `1px solid ${colors.accent}`,
              borderRadius: 4,
              paddingTop: 6,
              paddingBottom: 6,
              paddingLeft: 16,
              paddingRight: 16,
            },
            [
              text(tag, {
                fontFamily: MONO,
                fontSize: 22,
                fontWeight: 500,
                color: colors.accent,
              }),
            ],
          ),
        ),
      ),
    );
  }

  footerChildren.push(
    box({ height: 1, backgroundColor: colors.grid, marginBottom: 20 }),
    box({ justifyContent: "space-between" }, [
      text(`FONTE — ${data.sourceCredit}`, {
        fontFamily: MONO,
        fontSize: 22,
        fontWeight: 500,
        textTransform: "uppercase",
        color: colors.muted,
      }),
      text(data.date, {
        fontFamily: MONO,
        fontSize: 22,
        fontWeight: 500,
        textTransform: "uppercase",
        color: colors.muted,
      }),
    ]),
  );

  const footer = box({ flexDirection: "column" }, footerChildren);

  // --------------------------------------------------------------- conteúdo
  const contentChildren: TemplateNode[] = fill
    ? [header, middle, footer]
    : [
        header,
        box({ flexDirection: "column", marginTop: topGap }, [middle]),
        box({ flex: 1 }),
        footer,
      ];

  const content = box(
    {
      position: "relative",
      flexDirection: "column",
      flex: 1,
      paddingTop: 100,
      paddingLeft: 80,
      paddingRight: 80,
      paddingBottom: 70,
    },
    contentChildren,
  );

  return box(
    {
      position: "relative",
      flexDirection: "column",
      width,
      height,
      backgroundColor: colors.background,
      fontFamily: theme.fontFamily,
      color: colors.title,
    },
    [...layers, content],
  );
}
