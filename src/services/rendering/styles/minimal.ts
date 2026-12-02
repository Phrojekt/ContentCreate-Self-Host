// Estilo "Minimal" (DEC-030): branco, uma única cor de destaque em pontos
// mínimos, barra de progresso estilo stories e muito respiro. Nada disputa
// com o texto — para notícias cuja força está no argumento, não no visual.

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
import { progressBar } from "./didatico";
import {
  archetypeBody,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildMinimal(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const WHITE = mix(t.paper, "#FFFFFF", 0.85);
  const pad = 96;
  const inner = width - pad * 2;
  const p: Palette = {
    bg: WHITE,
    ink: t.ink,
    muted: t.inkMuted,
    accent: readableOn(theme.colors.accent, WHITE, 4.5),
    line: mix(WHITE, t.ink, 0.1),
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 700,
    textScale: 1.04,
    innerWidth: inner,
    comparisonPanels: false,
    quoteMark: "“",
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const header = box({ flexDirection: "column", gap: 34 }, [
    position
      ? progressBar(position.index, position.total, p.ink, p.line, 4)
      : box({ height: 4, backgroundColor: p.line }),
    box({ justifyContent: "space-between", alignItems: "center" }, [
      box({ alignItems: "center", gap: 14 }, [
        box({
          width: 14,
          height: 14,
          borderRadius: 14,
          backgroundColor: p.accent,
        }),
        text(theme.brand, { fontSize: 24, fontWeight: 600, color: p.ink }),
      ]),
      text(categoryLabel, {
        fontSize: 20,
        fontWeight: 600,
        letterSpacing: 2,
        textTransform: "uppercase",
        color: p.muted,
      }),
    ]),
  ]);

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.86 : 1.02);
    const kids: TemplateNode[] = [];
    if (hasImage) {
      kids.push(
        image(data.backgroundImageUrl!, {
          width: inner,
          height: Math.round(height * (format === "portrait" ? 0.34 : 0.28)),
          borderRadius: 16,
          marginBottom: 48,
        }),
      );
    }
    kids.push(
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 700,
        lineHeight: 1.12,
        letterSpacing: -2.5,
        color: p.ink,
      }),
    );
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontSize: 30,
          fontWeight: 400,
          lineHeight: 1.55,
          color: p.muted,
          marginTop: 34,
        }),
      );
    }
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center" },
      [box({ flexDirection: "column" }, kids)],
    );
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center" },
      [body.node],
    );
  }

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: true,
      fillColor: p.surface,
      fillInk: p.ink,
    });
    if (tags) footerKids.push(box({ marginBottom: 28 }, [tags]));
  }
  footerKids.push(
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 70), {
        fontSize: 21,
        fontWeight: 500,
        color: p.muted,
      }),
      text(
        position
          ? isLast
            ? `${pad2(position.index)}/${pad2(position.total)}`
            : "Arraste »"
          : "",
        {
          fontSize: 22,
          fontWeight: 700,
          color: position && !isLast ? p.accent : p.muted,
        },
      ),
    ]),
  );

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: p.bg,
      color: p.ink,
      fontFamily: theme.fontFamily,
      paddingTop: 64,
      paddingBottom: 72,
      paddingLeft: pad,
      paddingRight: pad,
    },
    [header, middle, box({ flexDirection: "column" }, footerKids)],
  );
}
