// Estilo "Aurora" (DEC-030): fundo escuro com brilhos difusos da cor da
// categoria (gradientes radiais) e o conteúdo num cartão de vidro. Visual de
// produto de tecnologia — moderno sem perder a sobriedade.

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  alpha,
  box,
  clampText,
  fitTitle,
  image,
  mix,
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

export function buildAurora(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const { colors } = theme;
  const pad = 72;
  const cardPad = 56;
  const inner = width - pad * 2 - cardPad * 2;
  const base = mix(colors.background, "#000000", 0.2);
  const glow = colors.accent;
  const glow2 = mix(colors.accent, "#FFFFFF", 0.35);
  const p: Palette = {
    bg: base,
    ink: "#F5F7FC",
    muted: "rgba(245, 247, 252, 0.74)",
    accent: mix(colors.accent, "#FFFFFF", 0.25),
    line: "rgba(255, 255, 255, 0.16)",
    surface: "rgba(255, 255, 255, 0.07)",
  };
  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 800,
    textScale: 1.02,
    innerWidth: inner,
    comparisonPanels: true,
    quoteMark: "“",
    displayFamily: GROTESK,
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);
  // Os brilhos mudam de lugar a cada slide — o carrossel "respira" ao deslizar.
  const shift = position ? ((position.index - 1) % 3) * 30 : 0;

  const glass = {
    backgroundColor: "rgba(255, 255, 255, 0.07)",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    borderRadius: 999,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 18,
    paddingRight: 18,
  };

  const header = box(
    { justifyContent: "space-between", alignItems: "center" },
    [
      box({ alignItems: "center", gap: 14 }, [
        box({
          width: 18,
          height: 18,
          borderRadius: 18,
          backgroundImage: `linear-gradient(135deg, ${glow2}, ${glow})`,
        }),
        text(theme.brand, { fontSize: 26, fontWeight: 700, color: p.ink }),
      ]),
      box(glass, [
        text(
          position ? `${position.index} / ${position.total}` : categoryLabel,
          { fontSize: 20, fontWeight: 600, color: p.ink },
        ),
      ]),
    ],
  );

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: true,
      fillColor: "rgba(255, 255, 255, 0.1)",
      fillInk: p.ink,
    });
    if (tags) footerKids.push(box({ marginBottom: 24 }, [tags]));
  }
  footerKids.push(
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
        fontSize: 21,
        fontWeight: 500,
        color: p.muted,
      }),
      position && !isLast
        ? text("Arraste »", { fontSize: 22, fontWeight: 700, color: p.accent })
        : text("", { fontSize: 22 }),
    ]),
  );
  const footer = box({ flexDirection: "column" }, footerKids);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const title = fitTitle(data.shortTitle, 1.1);
    const kids: TemplateNode[] = [
      box({ ...glass, alignSelf: "flex-start", marginBottom: 28 }, [
        text(categoryLabel, {
          fontSize: 20,
          fontWeight: 700,
          letterSpacing: 2,
          textTransform: "uppercase",
          color: p.accent,
        }),
      ]),
      text(title.text, {
        fontSize: title.fontSize,
        fontFamily: GROTESK,
        fontWeight: 700,
        lineHeight: 1.05,
        letterSpacing: -3,
        color: p.ink,
      }),
    ];
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontSize: 30,
          fontWeight: 400,
          lineHeight: 1.5,
          color: p.muted,
          marginTop: 28,
        }),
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
    const body = archetypeBody(data, archetype, format, p, o);
    middle = box(
      {
        flexDirection: "column",
        flex: 1,
        justifyContent: "center",
        marginTop: 36,
        marginBottom: 36,
      },
      [
        box(
          {
            flexDirection: "column",
            backgroundColor: "rgba(255, 255, 255, 0.06)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 36,
            padding: cardPad,
          },
          [body.node],
        ),
      ],
    );
  }

  const layers: TemplateNode[] = [];
  if (archetype === "cover" && data.backgroundImageUrl) {
    layers.push(
      image(data.backgroundImageUrl, {
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
      }),
      box({
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        backgroundImage: `linear-gradient(180deg, ${alpha(base, 0.15)} 0%, ${alpha(base, 0.55)} 40%, ${alpha(base, 0.97)} 78%)`,
      }),
    );
  } else {
    layers.push(
      box({
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        backgroundImage: `radial-gradient(circle at ${15 + shift}% ${8 + shift / 2}%, ${alpha(glow, 0.55)} 0%, ${alpha(glow, 0)} 48%), radial-gradient(circle at ${92 - shift}% ${96 - shift / 3}%, ${alpha(glow2, 0.4)} 0%, ${alpha(glow2, 0)} 45%)`,
      }),
    );
  }

  return box(
    {
      position: "relative",
      flexDirection: "column",
      width,
      height,
      backgroundColor: base,
      color: p.ink,
      fontFamily: theme.fontFamily,
    },
    [
      ...layers,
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
