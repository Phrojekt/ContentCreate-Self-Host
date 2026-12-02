// Estilo "Didático" (DEC-030): cartão claro sobre fundo tingido com a cor
// da categoria; cada slide é um PASSO numerado da explicação, com barra de
// progresso no topo do cartão e assinatura de autor na capa.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitTitle,
  image,
  inkFor,
  mix,
  readableOn,
  resolveArchetype,
  text,
  type TemplateNode,
  lightTones,
} from "../template-kit";
import {
  archetypeBody,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

/** Barra de progresso segmentada (um segmento por slide). */
export function progressBar(
  index: number,
  total: number,
  on: string,
  off: string,
  height = 6,
): TemplateNode {
  return box(
    { gap: 8 },
    Array.from({ length: total }, (_, i) =>
      box({
        flex: 1,
        height,
        borderRadius: height,
        backgroundColor: i < index ? on : off,
      }),
    ),
  );
}

export function buildDidatico(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const CARD = t.sheet;
  const margin = 52;
  const cardPad = 60;
  const inner = width - margin * 2 - cardPad * 2;
  const tint = mix(theme.colors.accent, t.paper, 0.8);
  const strong = readableOn(theme.colors.accent, CARD, 4.5);
  const p: Palette = {
    bg: CARD,
    ink: t.ink,
    muted: t.inkMuted,
    accent: strong,
    line: t.line,
    surface: mix(theme.colors.accent, CARD, 0.9),
  };
  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 800,
    textScale: 1.04,
    innerWidth: inner,
    comparisonPanels: true,
    quoteMark: "“",
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const top: TemplateNode[] = [];
  if (position) {
    top.push(progressBar(position.index, position.total, strong, p.line));
  }

  const handle = data.handle?.trim() ?? "";
  const author = box({ alignItems: "center", gap: 18 }, [
    box(
      {
        width: 64,
        height: 64,
        borderRadius: 64,
        backgroundColor: theme.colors.accent,
        alignItems: "center",
        justifyContent: "center",
      },
      [
        text(theme.brand.trim().charAt(0).toUpperCase() || "•", {
          fontSize: 30,
          fontWeight: 800,
          color: inkFor(theme.colors.accent),
        }),
      ],
    ),
    box({ flexDirection: "column", gap: 2 }, [
      text(theme.brand, { fontSize: 26, fontWeight: 800, color: p.ink }),
      text(handle || data.date, {
        fontSize: 22,
        fontWeight: 500,
        color: p.muted,
      }),
    ]),
  ]);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.86 : 1);
    const kids: TemplateNode[] = [];
    if (hasImage) {
      kids.push(
        image(data.backgroundImageUrl!, {
          width: inner,
          height: Math.round(height * (format === "portrait" ? 0.3 : 0.24)),
          borderRadius: 24,
          marginBottom: 34,
        }),
      );
    }
    kids.push(
      box(
        {
          alignSelf: "flex-start",
          backgroundColor: p.surface,
          paddingTop: 8,
          paddingBottom: 8,
          paddingLeft: 18,
          paddingRight: 18,
          borderRadius: 999,
          marginBottom: 26,
        },
        [
          text(categoryLabel, {
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: 2,
            textTransform: "uppercase",
            color: strong,
          }),
        ],
      ),
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 800,
        lineHeight: 1.1,
        letterSpacing: -2,
        color: p.ink,
      }),
    );
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontSize: 30,
          fontWeight: 400,
          lineHeight: 1.5,
          color: p.muted,
          marginTop: 26,
        }),
      );
    }
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center" },
      [box({ flexDirection: "column" }, kids)],
    );
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    const step = position
      ? box({ alignItems: "center", gap: 18, marginBottom: 30 }, [
          box(
            {
              width: 60,
              height: 60,
              borderRadius: 60,
              backgroundColor: theme.colors.accent,
              alignItems: "center",
              justifyContent: "center",
            },
            [
              text(String(position.index - 1), {
                fontSize: 28,
                fontWeight: 800,
                color: inkFor(theme.colors.accent),
              }),
            ],
          ),
          text(
            archetype === "closing"
              ? "Para fixar"
              : `Passo ${position.index - 1} de ${Math.max(position.index - 1, position.total - 2)}`,
            {
              fontSize: 22,
              fontWeight: 700,
              color: p.muted,
            },
          ),
        ])
      : null;
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        marginTop: 40,
        justifyContent: "center",
      },
      step ? [step, body.node] : [body.node],
    );
  }

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: true,
      fillColor: p.surface,
      fillInk: strong,
    });
    if (tags) footerKids.push(box({ marginBottom: 26 }, [tags]));
  }
  footerKids.push(
    box({ height: 1, backgroundColor: p.line, marginBottom: 20 }),
    box({ justifyContent: "space-between", alignItems: "center" }, [
      archetype === "cover"
        ? author
        : text(clampText(`Fonte: ${data.sourceCredit}`, 50), {
            fontSize: 22,
            fontWeight: 500,
            color: p.muted,
          }),
      position && !isLast
        ? box(
            {
              backgroundColor: p.ink,
              borderRadius: 999,
              paddingTop: 10,
              paddingBottom: 10,
              paddingLeft: 22,
              paddingRight: 22,
            },
            [
              text("Arraste »", {
                fontSize: 22,
                fontWeight: 800,
                color: "#FFFFFF",
              }),
            ],
          )
        : text(archetype === "cover" ? "" : data.date, {
            fontSize: 22,
            fontWeight: 500,
            color: p.muted,
          }),
    ]),
  );
  if (archetype === "cover") {
    footerKids.push(
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
        fontSize: 20,
        fontWeight: 500,
        color: p.muted,
        marginTop: 16,
      }),
    );
  }

  const card = box(
    {
      flexDirection: "column",
      flex: 1,
      backgroundColor: CARD,
      borderRadius: 40,
      padding: cardPad,
      boxShadow: "0 24px 60px rgba(23, 24, 28, 0.14)",
    },
    [...top, middle, box({ flexDirection: "column" }, footerKids)],
  );

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: tint,
      fontFamily: theme.fontFamily,
      color: p.ink,
      padding: margin,
    },
    [card],
  );
}
