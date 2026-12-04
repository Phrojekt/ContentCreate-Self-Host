// Primitivas compartilhadas pelos estilos de template (DEC-030). Tudo puro:
// recebe dados, devolve nós de layout no formato que o Satori consome.

import type {
  PostData,
  PostFormat,
  RenderTheme,
  SlideType,
  TemplateVariant,
} from "@/types";
import { SUPPORT_PHOTO_HEIGHT } from "@/constants/rendering";

/**
 * Nó de layout no formato que o Satori consome (mesma forma de um elemento
 * React: `{ type, props }`). Mantemos como objeto puro para o template ser uma
 * função testável, sem JSX nem dependência de runtime de renderização.
 */
export interface TemplateNode {
  type: "div" | "img" | "span";
  props: {
    style: Record<string, unknown>;
    children?: TemplateNode[] | string;
    src?: string;
  };
}

/** Família monoespaçada — tudo que é "dado/sistema" (brand guide sec 4). */
export const MONO = "JetBrains Mono";
/** Serifada de display (estilos editoriais — DEC-030). Pesos 400/600/800 + itálico. */
export const SERIF = "Fraunces";
/** Geométrica de display (cartaz/tecnologia — DEC-030). Pesos 500/700. */
export const GROTESK = "Space Grotesk";

/** Rótulo de categoria de fábrica (brand guide sec 3). */
export const VARIANT_LABEL: Partial<Record<TemplateVariant, string>> = {
  default: "IA",
  breaking: "LANÇAMENTO",
  data: "ANALYTICS",
  business: "NEGÓCIOS",
};

/** Zero-padding do contador de slides (`01/06`) e do índice na margem. */
export const pad2 = (n: number): string => String(n).padStart(2, "0");

/**
 * Normaliza espaços e, só se passar de `max`, encurta SEM cortar palavra:
 * prefere terminar na última frase completa; senão, na última palavra + "…".
 * (Antes cortava no meio da palavra — "texto pela metade".)
 */
export function clampText(value: string, max: number): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= max) return normalized;
  const head = normalized.slice(0, max);
  const sentenceEnd = Math.max(
    head.lastIndexOf(". "),
    head.lastIndexOf("! "),
    head.lastIndexOf("? "),
  );
  if (sentenceEnd >= max * 0.55) return head.slice(0, sentenceEnd + 1);
  const space = head.slice(0, max - 1).lastIndexOf(" ");
  const cut = space > max * 0.5 ? head.slice(0, space) : head.slice(0, max - 1);
  return `${cut.replace(/[\s,;:–—-]+$/, "")}…`;
}

/** Atalho para nós span com texto. */
export function text(
  children: string,
  style: Record<string, unknown>,
): TemplateNode {
  return { type: "span", props: { style, children } };
}

/** Atalho para nós div (Satori exige display:flex em containers). */
export function box(
  style: Record<string, unknown>,
  children?: TemplateNode[],
): TemplateNode {
  return {
    type: "div",
    props: {
      style: { display: "flex", ...style },
      ...(children ? { children } : {}),
    },
  };
}

/** Imagem posicionada (fundo ou bloco), sempre com `objectFit: cover`. */
export function image(
  src: string,
  style: Record<string, unknown>,
): TemplateNode {
  return {
    type: "img",
    props: { src, style: { objectFit: "cover", ...style } },
  };
}

/**
 * Faixa de foto de apoio no topo do miolo de um slide de contexto (DEC-037).
 * Largura = a do miolo; altura fixa por formato; recorte `cover`.
 */
export function supportPhoto(
  src: string,
  width: number,
  format: PostFormat,
  radius = 14,
): TemplateNode {
  return image(src, {
    width,
    height: SUPPORT_PHOTO_HEIGHT[format],
    borderRadius: radius,
    flexShrink: 0,
  });
}

// ------------------------------------------------------------------- textos

/**
 * Ajusta a manchete ao espaço (robustez — o layout aguenta título de 4 ou de 40
 * palavras). Tamanho da fonte por faixa de comprimento; títulos absurdos são
 * truncados com reticências. `scale` deixa cada estilo usar a mesma régua
 * com outra presença (ex.: 1.15 no estilo Manchete).
 */
export function fitTitle(
  title: string,
  scale = 1,
): { text: string; fontSize: number } {
  const text = clampText(title, 200);

  let fontSize: number;
  if (text.length <= 36) fontSize = 84;
  else if (text.length <= 70) fontSize = 66;
  else if (text.length <= 120) fontSize = 52;
  else fontSize = 42;

  return { text, fontSize: Math.round(fontSize * scale) };
}

export interface FittedSlideText {
  leadText: string;
  leadSize: number;
  bodyText: string;
  bodySize: number;
  /** O texto não cabe junto da foto de apoio: o slide deve sair sem ela. */
  dropPhoto?: boolean;
}

/** Largura média de um caractere em relação ao corpo da fonte (Inter, PT-BR). */
const CHAR_W_BODY = 0.54;
const CHAR_W_LEAD = 0.58; // negrito/display é mais largo

/** Linhas que um texto ocupa numa largura, quebrando por palavra (estimativa). */
export function estimateLines(
  value: string,
  fontSize: number,
  width: number,
  charWidth = CHAR_W_BODY,
): number {
  const perLine = Math.max(8, Math.floor(width / (fontSize * charWidth)));
  let lines = 1;
  let used = 0;
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const len = word.length;
    if (used === 0) used = len;
    else if (used + 1 + len <= perLine) used += 1 + len;
    else {
      lines++;
      used = len;
    }
  }
  return value.trim() ? lines : 0;
}

/** Altura útil (px) do bloco gancho + parágrafo, já sem cabeçalho e rodapé. */
/** Abaixo deste corpo de texto, a foto de apoio sai para o texto respirar. */
const MIN_SIZE_WITH_PHOTO = 31;

const TEXT_BLOCK_HEIGHT: Record<PostFormat, number> = {
  square: 500,
  portrait: 780,
};

export interface FitSlideOptions {
  /** Com foto de apoio (DEC-037): a faixa da foto sai da altura útil. */
  withPhoto?: boolean;
  format?: PostFormat;
  /** Largura do miolo em px. */
  width?: number;
  /** Escala tipográfica do estilo (`textScale`). */
  scale?: number;
}

/**
 * Ajusta gancho + parágrafo ao ESPAÇO REAL do slide (não a um teto fixo de
 * caracteres): testa tamanhos de fonte do maior para o menor e fica com o
 * maior em que o conjunto cabe. Só se nem o menor couber, o parágrafo perde
 * as últimas FRASES inteiras — nunca corta palavra no meio.
 */
export function fitSlideText(
  lead: string,
  body: string,
  options: FitSlideOptions | boolean = {},
): FittedSlideText {
  const o: FitSlideOptions =
    typeof options === "boolean" ? { withPhoto: options } : options;
  const format = o.format ?? "square";
  const width = o.width ?? 920;
  const scale = o.scale ?? 1;
  const height =
    TEXT_BLOCK_HEIGHT[format] -
    (o.withPhoto ? SUPPORT_PHOTO_HEIGHT[format] + 20 : 0);

  const leadText = clampText(lead, 240);
  let bodyText = body.trim().replace(/\s+/g, " ");

  const measure = (bodySize: number, b: string) => {
    const leadSize = Math.round(
      bodySize * (leadText.length > 50 ? 1.12 : 1.28),
    );
    const leadH = leadText
      ? estimateLines(leadText, leadSize * scale, width, CHAR_W_LEAD) *
          leadSize *
          scale *
          1.2 +
        24
      : 0;
    const bodyH =
      estimateLines(b, bodySize * scale, width) * bodySize * scale * 1.5;
    return { leadSize, fits: leadH + bodyH <= height };
  };

  const sizes = [52, 48, 44, 40, 37, 34, 31, 29, 27, 25];
  for (const size of sizes) {
    const m = measure(size, bodyText);
    if (m.fits) {
      // Com foto, letra miúda não vale a foto: o slide sai sem ela.
      if (o.withPhoto && size < MIN_SIZE_WITH_PHOTO) {
        return {
          ...fitSlideText(lead, body, { ...o, withPhoto: false }),
          dropPhoto: true,
        };
      }
      return {
        leadText,
        leadSize: Math.round(m.leadSize * scale),
        bodyText,
        bodySize: Math.round(size * scale),
      };
    }
  }
  if (o.withPhoto) {
    return {
      ...fitSlideText(lead, body, { ...o, withPhoto: false }),
      dropPhoto: true,
    };
  }
  // Nem a menor fonte comporta: tira frases inteiras do fim até caber.
  const min = sizes[sizes.length - 1]!;
  const sentences = bodyText.match(/[^.!?]+[.!?]+["”)]?|\S[^.!?]*$/g) ?? [
    bodyText,
  ];
  while (sentences.length > 1 && !measure(min, bodyText).fits) {
    sentences.pop();
    bodyText = sentences.join(" ").trim();
  }
  if (!measure(min, bodyText).fits) {
    bodyText = clampText(bodyText, Math.floor(bodyText.length * 0.8));
  }
  return {
    leadText,
    leadSize: Math.round(measure(min, bodyText).leadSize * scale),
    bodyText,
    bodySize: Math.round(min * scale),
  };
}

/**
 * Ajusta o valor gigante do arquétipo Estatística (brand guide sec 6.3).
 * Encolhe por comprimento; retrato tem mais altura → escala maior.
 */
export function fitStatValue(
  value: string,
  format: PostFormat,
): { text: string; fontSize: number } {
  const text = clampText(value, 16);
  const portrait = format === "portrait";

  let fontSize: number;
  if (text.length <= 4) fontSize = portrait ? 220 : 170;
  else if (text.length <= 7) fontSize = portrait ? 180 : 140;
  else if (text.length <= 11) fontSize = portrait ? 140 : 110;
  else fontSize = portrait ? 104 : 88;

  return { text, fontSize };
}

/** Ajusta o texto do arquétipo Citação (brand guide sec 6.5) por comprimento. */
export function fitQuoteText(text: string): { text: string; fontSize: number } {
  const clamped = clampText(text, 360);

  let fontSize: number;
  if (clamped.length <= 120) fontSize = 56;
  else if (clamped.length <= 200) fontSize = 50;
  else if (clamped.length <= 300) fontSize = 44;
  else fontSize = 40;

  return { text: clamped, fontSize };
}

/**
 * Tamanho dos valores das duas colunas da Comparação (brand guide sec 6.4) —
 * o MAIOR dos dois manda (colunas simétricas, mesma escala nos dois lados).
 */
export function fitComparisonValueSize(left: string, right: string): number {
  const len = Math.max(clampText(left, 40).length, clampText(right, 40).length);
  if (len <= 8) return 96;
  if (len <= 14) return 72;
  if (len <= 22) return 52;
  return 40;
}

/**
 * Resolve o arquétipo efetivo do slide. `slideType` explícito vale, mas com
 * salvaguarda: arquétipos que exigem dados dedicados (stat/comparison/quote)
 * caem para "context" quando o campo não veio — layout nunca quebra por dado
 * faltando. Sem `slideType` (rascunhos antigos): com `body` é contexto, sem
 * `body` é capa — o comportamento anterior.
 */
export function resolveArchetype(data: PostData): SlideType {
  const declared = data.slideType;
  if (declared === "stat" && data.stat) return "stat";
  if (declared === "comparison" && data.comparison) return "comparison";
  if (declared === "quote" && data.quote) return "quote";
  if (declared === "cover") return "cover";
  if (declared === "closing") return "closing";
  return data.body ? "context" : "cover";
}

/** Hashtags visíveis no slide (máx. 5, sempre com `#`). */
export function visibleHashtags(data: PostData): string[] {
  return (data.hashtags ?? [])
    .slice(0, 5)
    .map((h) => (h.startsWith("#") ? h : `#${h}`));
}

// -------------------------------------------------------------------- cores

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (rgb: [number, number, number]): string =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/** Mistura `a` com `b` (`t` = peso de `b`, 0–1). Cor inválida → `a`. */
export function mix(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return a;
  return toHex([
    ca[0] + (cb[0] - ca[0]) * t,
    ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t,
  ]);
}

/** Luminância relativa WCAG (0 = preto, 1 = branco). */
export function luminance(hex: string): number {
  const c = parseHex(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG entre duas cores. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Escurece (ou clareia) `color` até atingir `min` de contraste sobre `bg`.
 * Usado nos estilos claros: os accents da marca foram calibrados para fundo
 * escuro e somem sobre papel — aqui viram a versão legível do mesmo matiz.
 */
export function readableOn(color: string, bg: string, min = 4.5): string {
  if (contrast(color, bg) >= min) return color;
  const target = luminance(bg) > 0.5 ? "#000000" : "#FFFFFF";
  for (let t = 0.1; t <= 1; t += 0.05) {
    const candidate = mix(color, target, t);
    if (contrast(candidate, bg) >= min) return candidate;
  }
  return target;
}

/** `#RRGGBB` → `rgba(r, g, b, a)` (cor inválida → a própria string). */
export function alpha(hex: string, a: number): string {
  const c = parseHex(hex);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})` : hex;
}

/** Texto escuro ou claro, o que tiver mais contraste sobre `bg`. */
export function inkFor(
  bg: string,
  dark = "#0A0C12",
  light = "#FFFFFF",
): string {
  return contrast(dark, bg) >= contrast(light, bg) ? dark : light;
}

/** Tons claros de fábrica (DEC-030) — iguais ao padrão em config/. */
export const DEFAULT_LIGHT = {
  paper: "#F5F2EA",
  ink: "#15171C",
  inkMuted: "#555B66",
} as const;

/**
 * Tons claros efetivos do tema (editáveis na Identidade). Cada estilo claro
 * deriva as suas variações daqui (`mix` com branco/preto), então trocar o
 * papel ou a tinta na plataforma muda todos os estilos claros juntos.
 */
export function lightTones(theme: RenderTheme): {
  paper: string;
  ink: string;
  inkMuted: string;
  /** Papel clareado (cartões/folhas brancas sobre o papel). */
  sheet: string;
  /** Linha fina sobre o papel. */
  line: string;
  /** Superfície levemente mais escura que o papel (painéis). */
  panel: string;
} {
  const paper = theme.colors.paper ?? DEFAULT_LIGHT.paper;
  const ink = theme.colors.ink ?? DEFAULT_LIGHT.ink;
  const inkMuted = theme.colors.inkMuted ?? DEFAULT_LIGHT.inkMuted;
  return {
    paper,
    ink,
    inkMuted,
    sheet: mix(paper, "#FFFFFF", 0.75),
    line: mix(paper, ink, 0.16),
    panel: mix(paper, ink, 0.06),
  };
}

/**
 * Primeiro número de um valor exibido ("1,4 dia" → 1.4, "US$ 2.300" → 2300,
 * "−52%" → -52, "3×" → 3). Vírgula é decimal (PT-BR); ponto seguido de 3
 * dígitos é milhar. Sem número → null. Usado pelos gráficos do Infográfico.
 */
export function parseDisplayNumber(value: string): number | null {
  const m = /([-−–]?)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?/.exec(value);
  if (!m) return null;
  const int = m[2]!.replace(/\./g, "");
  const n = Number(`${int}${m[3] ? `.${m[3]}` : ""}`);
  if (!Number.isFinite(n)) return null;
  return m[1] ? -n : n;
}

/** Pesos carregados por família (satori-renderer) — `weightFor` encaixa no mais próximo. */
const WEIGHTS: Record<string, number[]> = {
  Inter: [400, 600, 700, 800],
  "JetBrains Mono": [500, 700],
  Fraunces: [400, 600, 800],
  "Space Grotesk": [500, 700],
};

/** Peso disponível mais próximo do desejado (evita fallback sintético). */
export function weightFor(family: string, desired: number): number {
  const list = WEIGHTS[family] ?? WEIGHTS.Inter!;
  return list.reduce((best, w) =>
    Math.abs(w - desired) < Math.abs(best - desired) ? w : best,
  );
}
