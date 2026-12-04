// Estilo "Post" (DEC-030): cada slide é um cartão de publicação — avatar da
// marca, nome, @ e o texto como se fosse escrito pela pessoa. Formato de
// "fio" de comentário, muito lido no feed. Genérico de propósito: não imita
// a interface de nenhuma rede específica (sem selo, logotipo ou botões).

import { DIMENSIONS, SUPPORT_PHOTO_HEIGHT } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitSlideText,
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
  eyebrowNode,
  hashtagRow,
  type BodyOptions,
  type Palette,
} from "./shared";

export function buildPost(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const CARD = t.sheet;
  const { colors } = theme;
  const margin = 60;
  const cardPad = 56;
  const inner = width - margin * 2 - cardPad * 2;
  const ground = mix(colors.accent, t.paper, 0.86);
  const p: Palette = {
    bg: CARD,
    ink: t.ink,
    muted: t.inkMuted,
    accent: readableOn(colors.accent, CARD, 4.5),
    line: mix(CARD, t.ink, 0.1),
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: "Inter",
    labelFamily: "Inter",
    leadWeight: 700,
    textScale: 1,
    innerWidth: inner,
    comparisonPanels: true,
    quoteMark: "“",
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);
  const handle = data.handle?.trim() ?? "";

  const author = box({ alignItems: "center", gap: 18 }, [
    box(
      {
        width: 76,
        height: 76,
        borderRadius: 76,
        backgroundColor: colors.accent,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      },
      [
        text(theme.brand.trim().charAt(0).toUpperCase() || "•", {
          fontSize: 34,
          fontWeight: 800,
          color: inkFor(colors.accent),
        }),
      ],
    ),
    box({ flexDirection: "column", gap: 2, flex: 1 }, [
      text(theme.brand, { fontSize: 28, fontWeight: 800, color: p.ink }),
      text(
        [handle, position ? `${position.index}/${position.total}` : ""]
          .filter(Boolean)
          .join(" · ") || data.date,
        { fontSize: 23, fontWeight: 400, color: p.muted },
      ),
    ]),
    box(
      {
        backgroundColor: mix(colors.accent, CARD, 0.88),
        borderRadius: 999,
        paddingTop: 6,
        paddingBottom: 6,
        paddingLeft: 14,
        paddingRight: 14,
      },
      [
        text(categoryLabel, {
          fontSize: 18,
          fontWeight: 700,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          color: p.accent,
        }),
      ],
    ),
  ]);

  let content: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.78 : 0.95);
    const kids: TemplateNode[] = [
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 700,
        lineHeight: 1.2,
        letterSpacing: -1,
        color: p.ink,
      }),
    ];
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontSize: 30,
          fontWeight: 400,
          lineHeight: 1.45,
          color: p.ink,
          marginTop: 22,
        }),
      );
    }
    if (hasImage) {
      kids.push(
        image(data.backgroundImageUrl!, {
          width: inner,
          height: Math.round(height * (format === "portrait" ? 0.3 : 0.24)),
          borderRadius: 24,
          marginTop: 30,
          border: `1px solid ${p.line}`,
        }),
      );
    }
    content = box({ flexDirection: "column" }, kids);
  } else if (archetype === "context" || archetype === "closing") {
    // Gancho + parágrafo como UM texto corrido (é um post, não um slide).
    // A foto de apoio (DEC-037) entra como anexo do post, abaixo do texto.
    const photo =
      archetype === "context" && data.supportImageUrl
        ? data.supportImageUrl
        : undefined;
    const fitted = fitSlideText(data.lead ?? "", data.body ?? "", {
      withPhoto: Boolean(photo),
      format,
      width: inner,
    });
    const size = fitted.bodySize;
    const kids: TemplateNode[] = [];
    if (data.eyebrow?.trim()) kids.push(eyebrowNode(data.eyebrow, p, o));
    if (fitted.leadText) {
      kids.push(
        text(fitted.leadText, {
          fontSize: Math.round(size * 1.12),
          fontWeight: 800,
          lineHeight: 1.3,
          color: p.ink,
        }),
      );
    }
    kids.push(
      text(fitted.bodyText, {
        fontSize: size,
        fontWeight: 400,
        lineHeight: 1.5,
        color: p.ink,
      }),
    );
    if (photo && !fitted.dropPhoto) {
      kids.push(
        image(photo, {
          width: inner,
          height: SUPPORT_PHOTO_HEIGHT[format],
          borderRadius: 24,
          marginTop: 10,
          border: `1px solid ${p.line}`,
          flexShrink: 0,
        }),
      );
    }
    content = box({ flexDirection: "column", gap: 20 }, kids);
  } else {
    content = archetypeBody(data, archetype, format, p, o).node;
  }

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: "Inter",
      filled: false,
    });
    if (tags) footerKids.push(box({ marginBottom: 22 }, [tags]));
  }
  footerKids.push(
    box({ height: 1, backgroundColor: p.line, marginBottom: 18 }),
    box({ justifyContent: "space-between", alignItems: "center" }, [
      text(clampText(`Fonte: ${data.sourceCredit} · ${data.date}`, 60), {
        fontSize: 21,
        fontWeight: 400,
        color: p.muted,
      }),
      position && !isLast
        ? text("Continua »", { fontSize: 22, fontWeight: 700, color: p.accent })
        : text("", { fontSize: 22 }),
    ]),
  );

  const card = box(
    {
      flexDirection: "column",
      backgroundColor: CARD,
      borderRadius: 36,
      padding: cardPad,
      gap: 34,
      boxShadow: "0 18px 50px rgba(15, 20, 25, 0.12)",
      maxHeight: height - margin * 2,
    },
    [author, content, box({ flexDirection: "column" }, footerKids)],
  );

  return box(
    {
      flexDirection: "column",
      justifyContent: "center",
      width,
      height,
      backgroundColor: ground,
      fontFamily: theme.fontFamily,
      color: p.ink,
      padding: margin,
    },
    [card],
  );
}
