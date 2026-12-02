// Estilo "Cartaz" (DEC-030): pôster geométrico. Papel claro, formas
// chapadas (círculo da cor da categoria, bloco de tinta) que mudam de
// composição a cada slide, manchete em Space Grotesk maiúscula e apertada.
// Para notícia que precisa parar o polegar sem cair no clichê do neon.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitTitle,
  GROTESK,
  image,
  inkFor,
  lightTones,
  pad2,
  readableOn,
  resolveArchetype,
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

export function buildCartaz(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const { accent } = theme.colors;
  const pad = 76;
  const inner = width - pad * 2;
  const p: Palette = {
    bg: t.paper,
    ink: t.ink,
    muted: t.inkMuted,
    accent: readableOn(accent, t.paper, 4.5),
    line: t.ink,
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: GROTESK,
    labelFamily: GROTESK,
    leadWeight: 700,
    textScale: 1.04,
    innerWidth: inner,
    comparisonPanels: false,
    quoteMark: "“",
    displayFamily: GROTESK,
    showEyebrow: false,
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);
  const variant = position ? (position.index - 1) % 3 : 0;

  // Três composições de formas que se alternam ao deslizar. Na capa elas são
  // grandes; nos slides de texto ficam no canto superior direito, acima da
  // área de leitura (o miolo começa 120px abaixo do cabeçalho).
  const R = Math.round(width * 0.42);
  const c = Math.round(width * 0.2);
  const cornerShapes: TemplateNode[] =
    variant === 0
      ? [
          box({
            position: "absolute",
            top: -c,
            right: -c,
            width: c * 2,
            height: c * 2,
            borderRadius: c * 2,
            backgroundColor: accent,
          }),
        ]
      : variant === 1
        ? [
            box({
              position: "absolute",
              top: 0,
              right: 0,
              width: c * 1.2,
              height: c * 0.9,
              backgroundColor: accent,
            }),
            box({
              position: "absolute",
              top: c * 0.9,
              right: c * 1.2,
              width: c * 0.35,
              height: c * 0.35,
              backgroundColor: t.ink,
            }),
          ]
        : [
            box({
              position: "absolute",
              top: -c * 1.15,
              right: -c * 1.15,
              width: c * 2.3,
              height: c * 2.3,
              borderRadius: c * 2.3,
              backgroundColor: t.ink,
            }),
            box({
              position: "absolute",
              top: c * 1.05,
              right: c * 1.2,
              width: c * 0.3,
              height: c * 0.3,
              borderRadius: c,
              backgroundColor: accent,
            }),
          ];
  const coverShapes: TemplateNode[] =
    variant === 0
      ? [
          box({
            position: "absolute",
            top: -R * 0.35,
            right: -R * 0.3,
            width: R * 1.3,
            height: R * 1.3,
            borderRadius: R,
            backgroundColor: accent,
          }),
          box({
            position: "absolute",
            top: R * 0.55,
            right: R * 0.62,
            width: R * 0.34,
            height: R * 0.34,
            backgroundColor: t.ink,
          }),
        ]
      : variant === 1
        ? [
            box({
              position: "absolute",
              top: 0,
              right: 0,
              width: width * 0.3,
              height: height * 0.22,
              backgroundColor: accent,
            }),
            box({
              position: "absolute",
              top: height * 0.22,
              right: width * 0.3,
              width: R * 0.36,
              height: R * 0.36,
              borderRadius: R,
              backgroundColor: t.ink,
            }),
          ]
        : [
            box({
              position: "absolute",
              bottom: -R * 0.55,
              right: -R * 0.25,
              width: R * 1.1,
              height: R * 1.1,
              borderRadius: R,
              backgroundColor: accent,
            }),
          ];

  const header = box(
    { justifyContent: "space-between", alignItems: "center" },
    [
      box(
        {
          backgroundColor: t.ink,
          paddingTop: 8,
          paddingBottom: 8,
          paddingLeft: 16,
          paddingRight: 16,
        },
        [
          text(theme.brand.toUpperCase(), {
            fontFamily: GROTESK,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: 1.5,
            color: t.paper,
          }),
        ],
      ),
      text(position ? `${pad2(position.index)}/${pad2(position.total)}` : "", {
        fontFamily: GROTESK,
        fontSize: 26,
        fontWeight: 700,
        color:
          archetype !== "cover" && variant === 2
            ? t.paper
            : variant === 1 || (variant === 0 && archetype !== "cover")
              ? inkFor(accent)
              : t.ink,
      }),
    ],
  );

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, { family: GROTESK, filled: false });
    if (tags) footerKids.push(box({ marginBottom: 24 }, [tags]));
  }
  footerKids.push(
    box({ height: 6, backgroundColor: t.ink, marginBottom: 16 }),
    box({ justifyContent: "space-between" }, [
      text(clampText(`FONTE: ${data.sourceCredit} · ${data.date}`, 64), {
        fontFamily: GROTESK,
        fontSize: 20,
        fontWeight: 500,
        letterSpacing: 0.5,
        color: t.ink,
      }),
      text(position && !isLast ? "ARRASTE »" : "", {
        fontFamily: GROTESK,
        fontSize: 22,
        fontWeight: 700,
        color: p.accent,
      }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(
      data.shortTitle.toUpperCase(),
      hasImage ? 0.95 : 1.12,
    );
    const kids: TemplateNode[] = [
      box(
        {
          alignSelf: "flex-start",
          backgroundColor: accent,
          paddingTop: 6,
          paddingBottom: 6,
          paddingLeft: 14,
          paddingRight: 14,
          marginBottom: 24,
        },
        [
          text(categoryLabel, {
            fontFamily: GROTESK,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: 2,
            color: inkFor(accent),
          }),
        ],
      ),
      text(title.text, {
        fontFamily: GROTESK,
        fontSize: title.fontSize,
        fontWeight: 700,
        lineHeight: 0.98,
        letterSpacing: -2.5,
        color: t.ink,
      }),
    ];
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 180), {
          fontSize: 29,
          fontWeight: 400,
          lineHeight: 1.45,
          color: t.ink,
          marginTop: 26,
          maxWidth: inner - 60,
        }),
      );
    }
    const block = box({ flexDirection: "column" }, kids);
    middle = hasImage
      ? box(
          {
            flexDirection: "column",
            flex: 1,
            justifyContent: "flex-end",
            marginBottom: 36,
          },
          [
            box({ marginBottom: 36 }, [
              image(data.backgroundImageUrl!, {
                width: inner,
                height: Math.round(
                  height * (format === "portrait" ? 0.3 : 0.24),
                ),
                borderRadius: 0,
                border: `6px solid ${t.ink}`,
              }),
            ]),
            block,
          ],
        )
      : box(
          {
            flexDirection: "column",
            flex: 1,
            justifyContent: "flex-end",
            marginBottom: 36,
          },
          [block],
        );
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    const label = eyebrowFor(data, archetype);
    middle = box({ flexDirection: "column", flex: 1, marginTop: 120 }, [
      ...(label
        ? [
            text(label.toUpperCase(), {
              fontFamily: GROTESK,
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: 2,
              color: t.ink,
              marginBottom: 22,
            }),
          ]
        : []),
      box(
        {
          flexDirection: "column",
          flex: 1,
          justifyContent: body.fill ? "center" : "flex-start",
        },
        [body.node],
      ),
    ]);
  }

  return box(
    {
      position: "relative",
      flexDirection: "column",
      width,
      height,
      backgroundColor: t.paper,
      color: t.ink,
      fontFamily: theme.fontFamily,
    },
    [
      ...(archetype === "cover" ? coverShapes : cornerShapes),
      box(
        {
          position: "relative",
          flexDirection: "column",
          flex: 1,
          paddingTop: 64,
          paddingBottom: 60,
          paddingLeft: pad,
          paddingRight: pad,
        },
        [header, middle, footer],
      ),
    ],
  );
}
