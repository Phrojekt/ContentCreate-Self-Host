// Estilo "Manchete" (DEC-030): alto impacto. Capa, número e fechamento em
// BLOCO da cor da categoria (exceção deliberada à regra "accent nunca como
// fundo" do estilo Terminal); os slides de explicação voltam ao fundo escuro
// com uma faixa vertical da cor, criando ritmo forte/leve ao deslizar.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitTitle,
  image,
  inkFor,
  mix,
  pad2,
  resolveArchetype,
  text,
  type TemplateNode,
  GROTESK,
} from "../template-kit";
import {
  archetypeBody,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildManchete(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const { colors } = theme;
  const pad = 80;
  const inner = width - pad * 2;
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const onAccent = inkFor(colors.accent);
  const dark: Palette = {
    bg: colors.background,
    ink: colors.title,
    muted: colors.muted,
    accent: colors.accent,
    line: colors.grid,
    surface: colors.surface,
  };
  const loud: Palette = {
    bg: colors.accent,
    ink: onAccent,
    muted: mix(onAccent, colors.accent, 0.28),
    accent: onAccent,
    line: mix(onAccent, colors.accent, 0.7),
    surface: mix(colors.accent, onAccent, 0.12),
  };
  // Blocos de cor: capa, número e fechamento. O resto respira no escuro.
  const isLoud =
    archetype === "cover" || archetype === "stat" || archetype === "closing";
  const p = isLoud ? loud : dark;

  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 800,
    textScale: 1.1,
    innerWidth: inner - 40,
    comparisonPanels: true,
    quoteMark: "“",
    displayFamily: GROTESK,
  };

  const pill = (label: string): TemplateNode =>
    box(
      {
        backgroundColor: isLoud ? onAccent : colors.accent,
        paddingTop: 8,
        paddingBottom: 8,
        paddingLeft: 16,
        paddingRight: 16,
        borderRadius: 6,
      },
      [
        text(label, {
          fontSize: 20,
          fontWeight: 800,
          letterSpacing: 2,
          textTransform: "uppercase",
          color: isLoud ? colors.accent : onAccent,
        }),
      ],
    );

  const header = box(
    { justifyContent: "space-between", alignItems: "center" },
    [
      box({ alignItems: "center", gap: 18 }, [
        text(theme.brand, {
          fontSize: 26,
          fontWeight: 800,
          letterSpacing: -0.5,
          color: p.ink,
        }),
        pill(categoryLabel),
      ]),
      text(position ? `${position.index}/${position.total}` : "", {
        fontSize: 26,
        fontWeight: 800,
        color: p.ink,
      }),
    ],
  );

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: true,
      fillColor: p.surface,
      fillInk: p.ink,
    });
    if (tags) footerKids.push(box({ marginBottom: 26 }, [tags]));
  }
  footerKids.push(
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
        fontSize: 22,
        fontWeight: 600,
        color: p.muted,
      }),
      position && !isLast
        ? text("ARRASTE »", {
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: 1,
            color: p.accent,
          })
        : text("", { fontSize: 22 }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  const frame = (children: TemplateNode[], bg: string): TemplateNode =>
    box(
      {
        position: "relative",
        flexDirection: "column",
        width,
        height,
        backgroundColor: bg,
        color: p.ink,
        fontFamily: theme.fontFamily,
      },
      children,
    );

  const content = (middle: TemplateNode, top = 72): TemplateNode =>
    box(
      {
        flexDirection: "column",
        flex: 1,
        paddingTop: top,
        paddingBottom: 64,
        paddingLeft: pad,
        paddingRight: pad,
      },
      [header, middle, footer],
    );

  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.95 : 1.2);
    const titleNode = text(title.text, {
      fontSize: title.fontSize,
      fontFamily: GROTESK,
      fontWeight: 700,
      lineHeight: 1.02,
      letterSpacing: -3,
      color: p.ink,
    });
    const teaser =
      data.teaser && data.teaser.length > 30
        ? text(clampText(data.teaser, 180), {
            fontSize: 30,
            fontWeight: 600,
            lineHeight: 1.4,
            color: p.muted,
            marginTop: 26,
          })
        : null;
    const textBlock = box(
      {
        flexDirection: "column",
        flex: 1,
        justifyContent: "flex-end",
        marginBottom: 40,
      },
      teaser ? [titleNode, teaser] : [titleNode],
    );

    if (hasImage) {
      // Foto sangrando no topo, bloco de cor embaixo com a manchete.
      const photoH = Math.round(height * (format === "portrait" ? 0.46 : 0.4));
      return frame(
        [
          image(data.backgroundImageUrl!, { width, height: photoH }),
          box({ height: 14, backgroundColor: onAccent, opacity: 0.9 }),
          content(textBlock, 44),
        ],
        loud.bg,
      );
    }
    return frame(
      [
        // Marca d'água tipográfica: chevrons gigantes, quase transparentes.
        box({ position: "absolute", top: 120, right: -40, opacity: 0.12 }, [
          text("»", {
            fontSize: 620,
            fontWeight: 800,
            lineHeight: 1,
            color: onAccent,
          }),
        ]),
        content(textBlock),
      ],
      loud.bg,
    );
  }

  const body = archetypeBody(data, archetype, format, p, o);
  const index =
    position && !isLoud
      ? text(pad2(position.index), {
          fontSize: 120,
          fontWeight: 800,
          lineHeight: 1,
          letterSpacing: -6,
          color: colors.accent,
          marginBottom: 26,
        })
      : null;
  const middle = box(
    {
      flexDirection: "column",
      flex: 1,
      marginTop: 56,
      marginBottom: 36,
      justifyContent: body.fill ? "center" : "flex-start",
    },
    index ? [index, body.node] : [body.node],
  );

  return frame(
    [
      // Faixa vertical da cor (slides escuros) — assinatura do estilo.
      ...(isLoud
        ? []
        : [
            box({
              position: "absolute",
              top: 0,
              left: 0,
              width: 18,
              height,
              backgroundColor: colors.accent,
            }),
          ]),
      content(middle),
    ],
    p.bg,
  );
}
