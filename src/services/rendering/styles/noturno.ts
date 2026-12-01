// Estilo "Noturno" (DEC-030): revista de luxo à noite. Fundo escuro (tons
// escuros editáveis), moldura em fio fino, cabeçalho de revista em serifada,
// manchete e citações em Fraunces — itálico como ornamento. Composição
// centralizada na capa; texto corrido alinhado à esquerda para ler bem.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  alpha,
  box,
  clampText,
  fitTitle,
  image,
  mix,
  MONO,
  resolveArchetype,
  SERIF,
  text,
  type TemplateNode,
} from "../template-kit";
import {
  archetypeBody,
  eyebrowFor,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildNoturno(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const { colors } = theme;
  const frame = 34;
  const pad = 92;
  const inner = width - pad * 2;
  const bg = mix(colors.background, "#000000", 0.25);
  const gold = mix(colors.accent, "#FFFFFF", 0.3);
  const p: Palette = {
    bg,
    ink: colors.title,
    muted: colors.muted,
    accent: gold,
    line: alpha(colors.title, 0.22),
    surface: mix(bg, colors.title, 0.05),
  };
  const o: BodyOptions = {
    valueFamily: SERIF,
    labelFamily: MONO,
    leadWeight: 600,
    textScale: 1.04,
    innerWidth: inner,
    comparisonPanels: false,
    quoteMark: "“",
    displayFamily: SERIF,
    quoteItalic: true,
    showEyebrow: false,
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const masthead = box(
    { flexDirection: "column", alignItems: "center", gap: 12 },
    [
      text(theme.brand, {
        fontFamily: SERIF,
        fontSize: 44,
        fontWeight: 800,
        letterSpacing: -1,
        color: p.ink,
      }),
      box({ alignItems: "center", gap: 16 }, [
        box({ width: 60, height: 1, backgroundColor: p.line }),
        text(
          `${categoryLabel}  ·  ${position ? `Nº ${position.index} de ${position.total}` : data.date}`,
          {
            fontFamily: MONO,
            fontSize: 18,
            fontWeight: 500,
            letterSpacing: 3,
            textTransform: "uppercase",
            color: p.muted,
          },
        ),
        box({ width: 60, height: 1, backgroundColor: p.line }),
      ]),
    ],
  );

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, { family: MONO, filled: false });
    if (tags)
      footerKids.push(
        box({ justifyContent: "center", marginBottom: 24 }, [tags]),
      );
  }
  footerKids.push(
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit}`, 50), {
        fontFamily: MONO,
        fontSize: 18,
        fontWeight: 500,
        letterSpacing: 1,
        color: p.muted,
      }),
      text(position && !isLast ? "vire a página »" : data.date, {
        fontFamily: SERIF,
        fontStyle: position && !isLast ? "italic" : "normal",
        fontSize: 26,
        fontWeight: 400,
        color: position && !isLast ? gold : p.muted,
      }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.95 : 1.12);
    const kids: TemplateNode[] = [];
    if (hasImage) {
      kids.push(
        image(data.backgroundImageUrl!, {
          width: inner,
          height: Math.round(height * (format === "portrait" ? 0.33 : 0.27)),
          marginBottom: 44,
        }),
      );
    }
    kids.push(
      text(title.text, {
        fontFamily: SERIF,
        fontSize: title.fontSize,
        fontWeight: 600,
        lineHeight: 1.08,
        letterSpacing: -1.5,
        textAlign: "center",
        color: p.ink,
      }),
      box({
        width: 80,
        height: 2,
        backgroundColor: gold,
        marginTop: 34,
        marginBottom: 30,
      }),
    );
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: 32,
          fontWeight: 400,
          lineHeight: 1.45,
          textAlign: "center",
          color: p.muted,
        }),
      );
    }
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
      },
      kids,
    );
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    const label = eyebrowFor(data, archetype);
    const head = label
      ? text(label, {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: 30,
          fontWeight: 400,
          color: gold,
          marginBottom: 26,
        })
      : null;
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        justifyContent: body.fill ? "center" : "flex-start",
        marginTop: 64,
      },
      head ? [head, body.node] : [body.node],
    );
  }

  return box(
    {
      position: "relative",
      flexDirection: "column",
      width,
      height,
      backgroundColor: bg,
      color: p.ink,
      fontFamily: theme.fontFamily,
    },
    [
      // Moldura em fio fino — o "papel" da edição.
      box({
        position: "absolute",
        top: frame,
        left: frame,
        width: width - frame * 2,
        height: height - frame * 2,
        border: `1px solid ${alpha(colors.title, 0.2)}`,
      }),
      box(
        {
          position: "relative",
          flexDirection: "column",
          flex: 1,
          paddingTop: 76,
          paddingBottom: 70,
          paddingLeft: pad,
          paddingRight: pad,
        },
        [masthead, middle, footer],
      ),
    ],
  );
}
