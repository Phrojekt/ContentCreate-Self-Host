// Estilo "Editorial" (DEC-030): papel claro, cabeçalho de revista (fio
// grosso + fio fino), número de seção grande e a foto da notícia em BLOCO
// na capa — sem véu escuro, a imagem aparece como foi publicada.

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
  SERIF,
} from "../template-kit";
import {
  archetypeBody,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildEditorial(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const PAPER = t.paper;
  const pad = 80;
  const inner = width - pad * 2;
  const p: Palette = {
    bg: PAPER,
    ink: t.ink,
    muted: t.inkMuted,
    accent: readableOn(theme.colors.accent, PAPER, 4.5),
    line: t.line,
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: SERIF,
    labelFamily: "Inter",
    leadWeight: 600,
    displayFamily: SERIF,
    quoteItalic: true,
    textScale: 1.1,
    innerWidth: inner,
    comparisonPanels: false,
    quoteMark: "“",
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  // Cabeçalho de revista: marca à esquerda, folha à direita, fio duplo.
  const header = box({ flexDirection: "column", gap: 14 }, [
    box({ justifyContent: "space-between", alignItems: "flex-end" }, [
      text(theme.brand, {
        fontSize: 30,
        fontFamily: SERIF,
        fontWeight: 800,
        letterSpacing: -0.5,
        color: p.ink,
      }),
      text(
        position
          ? `${pad2(position.index)} / ${pad2(position.total)}`
          : data.date,
        { fontSize: 22, fontWeight: 600, color: p.muted },
      ),
    ]),
    box({ height: 4, backgroundColor: p.ink }),
    box({ height: 1, backgroundColor: p.ink, marginTop: -8 }),
  ]);

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, { family: "Inter", filled: false });
    if (tags) footerKids.push(box({ marginBottom: 24 }, [tags]));
  }
  footerKids.push(
    box({ height: 1, backgroundColor: p.line, marginBottom: 18 }),
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit}`, 60), {
        fontSize: 22,
        fontWeight: 500,
        color: p.muted,
      }),
      position && !isLast
        ? text("Continua »", { fontSize: 24, fontWeight: 800, color: p.accent })
        : text(position ? data.date : "", {
            fontSize: 22,
            fontWeight: 500,
            color: p.muted,
          }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const kicker = text(categoryLabel, {
      fontSize: 24,
      fontWeight: 800,
      letterSpacing: 3,
      textTransform: "uppercase",
      color: p.accent,
    });
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.92 : 1.12);
    const kids: TemplateNode[] = [];
    if (hasImage) {
      kids.push(
        image(data.backgroundImageUrl!, {
          width: inner,
          height: Math.round(height * (format === "portrait" ? 0.4 : 0.34)),
          marginBottom: 36,
        }),
      );
    }
    kids.push(
      kicker,
      text(title.text, {
        fontSize: Math.round(title.fontSize * 1.08),
        fontFamily: SERIF,
        fontWeight: 600,
        lineHeight: 1.06,
        letterSpacing: -2,
        color: p.ink,
        marginTop: 18,
      }),
    );
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        box({ gap: 20, marginTop: 30 }, [
          box({ width: 6, backgroundColor: p.accent, flexShrink: 0 }),
          text(clampText(data.teaser, 200), {
            fontSize: 30,
            fontWeight: 400,
            lineHeight: 1.45,
            color: p.muted,
          }),
        ]),
      );
    }
    // Sem foto, a manchete desce para a base da página (capa de revista).
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        justifyContent: hasImage ? "flex-start" : "flex-end",
        marginTop: 40,
        marginBottom: 40,
      },
      kids,
    );
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    const section = position
      ? box({ alignItems: "center", gap: 24, marginBottom: 34 }, [
          text(pad2(position.index), {
            fontSize: 110,
            fontFamily: SERIF,
            fontStyle: "italic",
            fontWeight: 400,
            lineHeight: 1,
            letterSpacing: -4,
            color: p.accent,
          }),
          box({ flex: 1, height: 2, backgroundColor: p.line }),
        ])
      : box({ height: 30 });
    middle = box(
      { flexDirection: "column", flex: 1, marginTop: 50, marginBottom: 30 },
      [
        section,
        body.fill
          ? box(
              { flexDirection: "column", flex: 1, justifyContent: "center" },
              [body.node],
            )
          : body.node,
      ],
    );
  }

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: p.bg,
      color: p.ink,
      fontFamily: theme.fontFamily,
      paddingTop: 72,
      paddingBottom: 64,
      paddingLeft: pad,
      paddingRight: pad,
    },
    [header, middle, footer],
  );
}
