// Estilo "Jornal" (DEC-030): linguagem de portal de notícias. Capa com a
// FOTO ocupando o slide e a manchete numa tarja escura na base; slides de
// explicação brancos, com etiqueta da categoria em bloco de cor e a faixa
// da marca no rodapé — o leitor reconhece "isto é notícia" em 1 segundo.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  alpha,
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
  eyebrowFor,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildJornal(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const INK = mix(t.ink, "#000000", 0.3);
  const { colors } = theme;
  const pad = 72;
  const inner = width - pad * 2;
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);
  const onAccent = inkFor(colors.accent);

  const tag = (label: string): TemplateNode =>
    box(
      {
        alignSelf: "flex-start",
        backgroundColor: colors.accent,
        paddingTop: 8,
        paddingBottom: 8,
        paddingLeft: 16,
        paddingRight: 16,
      },
      [
        text(label, {
          fontSize: 22,
          fontWeight: 800,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          color: onAccent,
        }),
      ],
    );

  // Faixa da marca — assinatura fixa na base de todo slide.
  const brandBar = (dark: boolean): TemplateNode =>
    box(
      {
        justifyContent: "space-between",
        alignItems: "center",
        height: 84,
        paddingLeft: pad,
        paddingRight: pad,
        backgroundColor: dark ? "#000000" : INK,
      },
      [
        box({ alignItems: "center", gap: 16 }, [
          box({ width: 10, height: 34, backgroundColor: colors.accent }),
          text(theme.brand, {
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: -0.3,
            color: "#FFFFFF",
          }),
        ]),
        text(
          position && !isLast
            ? `${position.index}/${position.total}  ·  Arraste »`
            : position
              ? `${position.index}/${position.total}`
              : data.date,
          { fontSize: 22, fontWeight: 700, color: "rgba(255,255,255,0.85)" },
        ),
      ],
    );

  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, 1.02);
    const ground = mix(colors.accent, "#000000", 0.55);
    const kids: TemplateNode[] = [
      tag(categoryLabel),
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 800,
        lineHeight: 1.08,
        letterSpacing: -1.5,
        color: "#FFFFFF",
        marginTop: 22,
      }),
    ];
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 180), {
          fontSize: 28,
          fontWeight: 500,
          lineHeight: 1.45,
          color: "rgba(255,255,255,0.82)",
          marginTop: 20,
        }),
      );
    }
    kids.push(
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
        fontSize: 20,
        fontWeight: 500,
        color: "rgba(255,255,255,0.65)",
        marginTop: 24,
      }),
    );
    return box(
      {
        position: "relative",
        flexDirection: "column",
        width,
        height,
        backgroundColor: ground,
        fontFamily: theme.fontFamily,
      },
      [
        ...(hasImage
          ? [
              image(data.backgroundImageUrl!, {
                position: "absolute",
                top: 0,
                left: 0,
                width,
                height,
              }),
            ]
          : []),
        box({
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          backgroundImage: hasImage
            ? `linear-gradient(180deg, ${alpha("#000000", 0)} 30%, ${alpha("#000000", 0.6)} 55%, ${alpha("#000000", 0.92)} 82%)`
            : `linear-gradient(160deg, ${alpha(colors.accent, 0.55)} 0%, ${alpha("#000000", 0.2)} 70%)`,
        }),
        box(
          {
            position: "relative",
            flexDirection: "column",
            flex: 1,
            justifyContent: "flex-end",
            paddingLeft: pad,
            paddingRight: pad,
            paddingBottom: 48,
          },
          kids,
        ),
        box({ position: "relative", flexDirection: "column" }, [
          brandBar(true),
        ]),
      ],
    );
  }

  const paper = t.sheet;
  const p: Palette = {
    bg: paper,
    ink: INK,
    muted: t.inkMuted,
    accent: readableOn(colors.accent, paper, 4.5),
    line: t.line,
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 800,
    textScale: 1.06,
    innerWidth: inner,
    comparisonPanels: true,
    quoteMark: "“",
    showEyebrow: false,
  };
  const body = archetypeBody(data, archetype, format, p, o);
  const label = eyebrowFor(data, archetype) || categoryLabel;

  const kids: TemplateNode[] = [tag(label)];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: true,
      fillColor: p.surface,
      fillInk: p.ink,
    });
    if (tags) kids.push(box({ marginTop: 30 }, [tags]));
  }

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: paper,
      color: INK,
      fontFamily: theme.fontFamily,
    },
    [
      box({ height: 8, backgroundColor: colors.accent }),
      box(
        {
          flexDirection: "column",
          flex: 1,
          paddingTop: 64,
          paddingBottom: 40,
          paddingLeft: pad,
          paddingRight: pad,
        },
        [
          kids[0]!,
          box(
            {
              flexDirection: "column",
              flex: 1,
              justifyContent: body.fill ? "center" : "flex-start",
              marginTop: 40,
            },
            [body.node],
          ),
          ...kids.slice(1),
          box({
            height: 1,
            backgroundColor: p.line,
            marginTop: 28,
            marginBottom: 16,
          }),
          text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
            fontSize: 20,
            fontWeight: 500,
            color: p.muted,
          }),
        ],
      ),
      brandBar(false),
    ],
  );
}
