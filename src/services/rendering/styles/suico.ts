// Estilo "Suíço" (DEC-030): design tipográfico internacional — grade rígida,
// fio preto grosso no topo, numeral gigante, alinhamento à esquerda e UM
// único bloco de cor. Autoridade pela ordem, não pela decoração.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitTitle,
  image,
  pad2,
  readableOn,
  resolveArchetype,
  text,
  type TemplateNode,
  lightTones,
  mix,
} from "../template-kit";
import {
  archetypeBody,
  eyebrowFor,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildSuico(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const WHITE = mix(t.paper, "#FFFFFF", 0.45);
  const BLACK = mix(t.ink, "#000000", 0.4);
  const pad = 72;
  const inner = width - pad * 2;
  const side = 260;
  const p: Palette = {
    bg: WHITE,
    ink: BLACK,
    muted: t.inkMuted,
    accent: readableOn(theme.colors.accent, WHITE, 4.5),
    line: BLACK,
    surface: t.panel,
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const header = box({ flexDirection: "column", gap: 18 }, [
    box({ height: 12, backgroundColor: BLACK }),
    box({ justifyContent: "space-between" }, [
      text(theme.brand.toUpperCase(), {
        fontSize: 22,
        fontWeight: 800,
        letterSpacing: 2,
        color: BLACK,
      }),
      text(categoryLabel, {
        fontSize: 22,
        fontWeight: 800,
        letterSpacing: 2,
        textTransform: "uppercase",
        color: p.accent,
      }),
      text(position ? `${pad2(position.index)}—${pad2(position.total)}` : "", {
        fontSize: 22,
        fontWeight: 800,
        color: BLACK,
      }),
    ]),
  ]);

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, { family: "Inter", filled: false });
    if (tags) footerKids.push(box({ marginBottom: 22 }, [tags]));
  }
  footerKids.push(
    box({ height: 3, backgroundColor: BLACK, marginBottom: 14 }),
    box({ justifyContent: "space-between" }, [
      text(clampText(`Fonte: ${data.sourceCredit}`, 50), {
        fontSize: 20,
        fontWeight: 600,
        color: BLACK,
      }),
      text(position && !isLast ? "Próximo »" : data.date, {
        fontSize: 20,
        fontWeight: 800,
        color: position && !isLast ? p.accent : BLACK,
      }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.95 : 1.15);
    const kids: TemplateNode[] = [];
    if (hasImage) {
      kids.push(
        box({ gap: 0, marginBottom: 40 }, [
          image(data.backgroundImageUrl!, {
            width: inner - 140,
            height: Math.round(height * (format === "portrait" ? 0.34 : 0.28)),
          }),
          box({ width: 140, backgroundColor: theme.colors.accent }),
        ]),
      );
    } else {
      kids.push(
        box({
          width: 170,
          height: 170,
          backgroundColor: theme.colors.accent,
          marginBottom: 56,
        }),
      );
    }
    kids.push(
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 800,
        lineHeight: 1.0,
        letterSpacing: -3.5,
        color: BLACK,
      }),
    );
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        box({ marginTop: 32, gap: 28 }, [
          box({ width: side - 28, flexShrink: 0 }, [
            text("Em resumo", { fontSize: 22, fontWeight: 800, color: BLACK }),
          ]),
          text(clampText(data.teaser, 200), {
            flex: 1,
            fontSize: 28,
            fontWeight: 400,
            lineHeight: 1.45,
            color: BLACK,
          }),
        ]),
      );
    }
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        justifyContent: "flex-end",
        marginBottom: 44,
      },
      kids,
    );
  } else {
    const fill =
      archetype === "stat" ||
      archetype === "comparison" ||
      archetype === "quote";
    const numeral = text(position ? pad2(position.index) : "—", {
      fontSize: fill ? 180 : 150,
      fontWeight: 800,
      lineHeight: 0.85,
      letterSpacing: -10,
      color: BLACK,
    });
    const label = eyebrowFor(data, archetype);
    const o: BodyOptions = {
      valueFamily: "Inter",
      labelFamily: "Inter",
      leadWeight: 800,
      textScale: fill ? 1 : 0.98,
      innerWidth: fill ? inner : inner - side,
      comparisonPanels: false,
      quoteMark: "“",
      showEyebrow: false,
    };
    const body = archetypeBody(data, archetype, format, p, o);
    const labelNode = label
      ? text(clampText(label, 40), {
          fontSize: 22,
          fontWeight: 800,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          color: p.accent,
          marginTop: 18,
        })
      : null;

    middle = fill
      ? box({ flexDirection: "column", flex: 1, marginTop: 48 }, [
          box({ alignItems: "flex-end", gap: 28 }, [
            numeral,
            ...(labelNode ? [labelNode] : []),
          ]),
          box({ height: 3, backgroundColor: BLACK, marginTop: 26 }),
          box({ flexDirection: "column", flex: 1, justifyContent: "center" }, [
            body.node,
          ]),
        ])
      : box({ flex: 1, marginTop: 48, gap: 0 }, [
          box({ flexDirection: "column", width: side, flexShrink: 0 }, [
            numeral,
            ...(labelNode ? [labelNode] : []),
          ]),
          box(
            {
              flexDirection: "column",
              flex: 1,
              borderTop: `3px solid ${BLACK}`,
              paddingTop: 28,
            },
            [body.node],
          ),
        ]);
  }

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: WHITE,
      color: BLACK,
      fontFamily: theme.fontFamily,
      paddingTop: 56,
      paddingBottom: 60,
      paddingLeft: pad,
      paddingRight: pad,
    },
    [header, middle, footer],
  );
}
