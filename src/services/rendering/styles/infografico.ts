// Estilo "Infográfico" (DEC-030): os números viram GRÁFICO. Porcentagem no
// slide de número → waffle 10×10 com a proporção; comparação com dois
// valores numéricos → barras proporcionais; capa com um gráfico de barras
// como textura de dado. Sem número interpretável, cai no layout padrão —
// nunca desenha proporção que o dado não sustenta (R1: zero invenção).

import { DIMENSIONS } from "@/constants/rendering";
import type { PostData, PostFormat, RenderTheme } from "@/types";
import {
  box,
  clampText,
  fitStatValue,
  fitTitle,
  image,
  lightTones,
  mix,
  MONO,
  pad2,
  parseDisplayNumber,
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

/** Waffle 10×10: `pct` células preenchidas (0–100). */
function waffle(
  pct: number,
  size: number,
  on: string,
  off: string,
): TemplateNode {
  const filled = Math.round(Math.max(0, Math.min(100, pct)));
  const cell = Math.floor((size - 9 * 6) / 10);
  return box(
    { flexWrap: "wrap", width: cell * 10 + 9 * 6, gap: 6 },
    Array.from({ length: 100 }, (_, i) =>
      box({
        width: cell,
        height: cell,
        borderRadius: 4,
        // Preenche de baixo para cima, como um copo enchendo.
        backgroundColor: 99 - i < filled ? on : off,
      }),
    ),
  );
}

export function buildInfografico(
  data: PostData,
  format: PostFormat,
  theme: RenderTheme,
  categoryLabel: string,
): TemplateNode {
  const { width, height } = DIMENSIONS[format];
  const t = lightTones(theme);
  const sheet = mix(t.paper, "#FFFFFF", 0.6);
  const { accent } = theme.colors;
  const strong = readableOn(accent, sheet, 4.5);
  const soft = mix(accent, sheet, 0.78);
  const pad = 76;
  const inner = width - pad * 2;
  const p: Palette = {
    bg: sheet,
    ink: t.ink,
    muted: t.inkMuted,
    accent: strong,
    line: mix(sheet, t.ink, 0.14),
    surface: t.panel,
  };
  const o: BodyOptions = {
    valueFamily: MONO,
    labelFamily: MONO,
    leadWeight: 800,
    textScale: 1,
    innerWidth: inner,
    comparisonPanels: true,
    quoteMark: "“",
    showEyebrow: false,
  };
  const position = data.position;
  const isLast = position ? position.index >= position.total : true;
  const archetype = resolveArchetype(data);

  const header = box(
    { justifyContent: "space-between", alignItems: "center" },
    [
      box({ alignItems: "flex-end", gap: 5 }, [
        ...[0.45, 0.7, 1].map((h) =>
          box({
            width: 8,
            height: Math.round(26 * h),
            backgroundColor: strong,
          }),
        ),
        text(theme.brand, {
          fontSize: 26,
          fontWeight: 800,
          color: t.ink,
          marginLeft: 10,
        }),
      ]),
      text(
        `${categoryLabel}${position ? ` · ${pad2(position.index)}/${pad2(position.total)}` : ""}`,
        {
          fontFamily: MONO,
          fontSize: 20,
          fontWeight: 500,
          letterSpacing: 1.5,
          textTransform: "uppercase",
          color: t.inkMuted,
        },
      ),
    ],
  );

  const label = (s: string): TemplateNode =>
    text(clampText(s.toUpperCase(), 40), {
      fontFamily: MONO,
      fontSize: 21,
      fontWeight: 500,
      letterSpacing: 2,
      color: strong,
      marginBottom: 18,
    });

  let middle: TemplateNode;
  if (archetype === "cover") {
    const hasImage = Boolean(data.backgroundImageUrl);
    const title = fitTitle(data.shortTitle, hasImage ? 0.9 : 1.04);
    // Textura de dado: barras crescentes (decorativas, sem valor — só motivo).
    const bars = [0.32, 0.48, 0.41, 0.63, 0.57, 0.82, 1];
    const chart = box(
      { alignItems: "flex-end", gap: 14, height: 190, marginBottom: 46 },
      bars.map((h, i) =>
        box({
          flex: 1,
          height: Math.round(190 * h),
          borderRadius: 6,
          backgroundColor: i === bars.length - 1 ? accent : soft,
        }),
      ),
    );
    const kids: TemplateNode[] = [
      hasImage
        ? image(data.backgroundImageUrl!, {
            width: inner,
            height: Math.round(height * (format === "portrait" ? 0.28 : 0.22)),
            borderRadius: 20,
            marginBottom: 44,
          })
        : chart,
      text(title.text, {
        fontSize: title.fontSize,
        fontWeight: 800,
        lineHeight: 1.08,
        letterSpacing: -2,
        color: t.ink,
      }),
    ];
    if (data.teaser && data.teaser.length > 30) {
      kids.push(
        text(clampText(data.teaser, 200), {
          fontSize: 29,
          fontWeight: 400,
          lineHeight: 1.5,
          color: t.inkMuted,
          marginTop: 24,
        }),
      );
    }
    middle = box(
      { flexDirection: "column", flex: 1, justifyContent: "center" },
      kids,
    );
  } else if (archetype === "stat" && data.stat) {
    const n = parseDisplayNumber(data.stat.value);
    const isPct = /%/.test(data.stat.value) && n !== null && Math.abs(n) <= 100;
    const { text: valueText, fontSize } = fitStatValue(data.stat.value, format);
    const support = data.stat.supporting?.trim() || data.body?.trim() || "";
    if (isPct) {
      const side = format === "portrait" ? 400 : 330;
      middle = box(
        { flexDirection: "column", flex: 1, justifyContent: "center" },
        [
          label(eyebrowFor(data, archetype)),
          box({ alignItems: "center", gap: 48 }, [
            waffle(Math.abs(n!), side, accent, mix(sheet, t.ink, 0.08)),
            box({ flexDirection: "column", flex: 1, gap: 18 }, [
              text(valueText, {
                fontFamily: MONO,
                fontSize: Math.round(fontSize * 0.62),
                fontWeight: 700,
                lineHeight: 1,
                color: strong,
              }),
              text(clampText(data.stat.label, 110), {
                fontSize: 32,
                fontWeight: 700,
                lineHeight: 1.25,
                color: t.ink,
              }),
            ]),
          ]),
          ...(support
            ? [
                text(clampText(support, 220), {
                  fontSize: 26,
                  lineHeight: 1.5,
                  color: t.inkMuted,
                  marginTop: 34,
                }),
              ]
            : []),
        ],
      );
    } else {
      const body = archetypeBody(data, archetype, format, p, o);
      middle = box(
        { flexDirection: "column", flex: 1, justifyContent: "center" },
        [label(eyebrowFor(data, archetype)), body.node],
      );
    }
  } else if (archetype === "comparison" && data.comparison) {
    const cmp = data.comparison;
    const a = parseDisplayNumber(cmp.leftValue);
    const b = parseDisplayNumber(cmp.rightValue);
    if (a !== null && b !== null && a > 0 && b > 0) {
      const max = Math.max(a, b);
      const track = inner;
      const row = (
        name: string,
        value: string,
        detail: string | undefined,
        v: number,
        hi: boolean,
      ): TemplateNode =>
        box({ flexDirection: "column", gap: 12 }, [
          box({ justifyContent: "space-between", alignItems: "flex-end" }, [
            text(clampText(name.toUpperCase(), 26), {
              fontFamily: MONO,
              fontSize: 21,
              fontWeight: 500,
              letterSpacing: 2,
              color: hi ? strong : t.inkMuted,
            }),
            text(clampText(value, 24), {
              fontFamily: MONO,
              fontSize: 54,
              fontWeight: 700,
              color: hi ? strong : t.ink,
            }),
          ]),
          box(
            {
              width: track,
              height: 44,
              borderRadius: 10,
              backgroundColor: mix(sheet, t.ink, 0.07),
            },
            [
              box({
                width: Math.max(18, Math.round((track * v) / max)),
                height: 44,
                borderRadius: 10,
                backgroundColor: hi ? accent : mix(t.ink, sheet, 0.45),
              }),
            ],
          ),
          ...(detail?.trim()
            ? [text(clampText(detail, 90), { fontSize: 25, color: t.inkMuted })]
            : []),
        ]);
      middle = box(
        { flexDirection: "column", flex: 1, justifyContent: "center", gap: 40 },
        [
          box({ flexDirection: "column" }, [
            label(eyebrowFor(data, archetype)),
            ...(data.lead?.trim()
              ? [
                  text(clampText(data.lead, 70), {
                    fontSize: 44,
                    fontWeight: 800,
                    lineHeight: 1.2,
                    color: t.ink,
                  }),
                ]
              : []),
          ]),
          row(cmp.leftLabel, cmp.leftValue, cmp.leftDetail, a, false),
          row(cmp.rightLabel, cmp.rightValue, cmp.rightDetail, b, true),
          text("Barras na mesma escala, a partir dos valores do slide.", {
            fontFamily: MONO,
            fontSize: 17,
            color: t.inkMuted,
          }),
        ],
      );
    } else {
      const body = archetypeBody(data, archetype, format, p, o);
      middle = box(
        { flexDirection: "column", flex: 1, justifyContent: "center" },
        [label(eyebrowFor(data, archetype)), body.node],
      );
    }
  } else {
    const body = archetypeBody(data, archetype, format, p, o);
    const lbl = eyebrowFor(data, archetype);
    // Eixo vertical com marcas — o texto "anotado" sobre uma régua.
    middle = box({ flex: 1, gap: 34, marginTop: 60 }, [
      box(
        {
          flexDirection: "column",
          alignItems: "center",
          width: 34,
          flexShrink: 0,
        },
        [
          box({
            width: 18,
            height: 18,
            borderRadius: 18,
            backgroundColor: accent,
          }),
          box({ width: 3, flex: 1, backgroundColor: mix(sheet, t.ink, 0.12) }),
        ],
      ),
      box(
        {
          flexDirection: "column",
          flex: 1,
          justifyContent: body.fill ? "center" : "flex-start",
        },
        [...(lbl ? [label(lbl)] : []), body.node],
      ),
    ]);
  }

  const footerKids: TemplateNode[] = [];
  if (isLast) {
    const tags = hashtagRow(data, p, {
      family: MONO,
      filled: true,
      fillColor: mix(accent, sheet, 0.86),
      fillInk: strong,
    });
    if (tags) footerKids.push(box({ marginBottom: 24 }, [tags]));
  }
  footerKids.push(
    box({
      height: 2,
      backgroundColor: mix(sheet, t.ink, 0.12),
      marginBottom: 16,
    }),
    box({ justifyContent: "space-between" }, [
      text(clampText(`FONTE: ${data.sourceCredit} · ${data.date}`, 64), {
        fontFamily: MONO,
        fontSize: 18,
        fontWeight: 500,
        color: t.inkMuted,
      }),
      text(position && !isLast ? "ARRASTE »" : "", {
        fontFamily: MONO,
        fontSize: 20,
        fontWeight: 700,
        color: strong,
      }),
    ]),
  );

  return box(
    {
      flexDirection: "column",
      width,
      height,
      backgroundColor: sheet,
      color: t.ink,
      fontFamily: theme.fontFamily,
      paddingTop: 64,
      paddingBottom: 60,
      paddingLeft: pad,
      paddingRight: pad,
    },
    [header, middle, box({ flexDirection: "column" }, footerKids)],
  );
}
