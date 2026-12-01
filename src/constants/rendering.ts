import type { PostFormat, TemplateStyle } from "@/types";

/** Dimensões por formato (px). Instagram: quadrado 1:1 e retrato 4:5. */
export const DIMENSIONS: Record<PostFormat, { width: number; height: number }> =
  {
    square: { width: 1080, height: 1080 },
    portrait: { width: 1080, height: 1350 },
  };

export const DEFAULT_FORMAT: PostFormat = "square";

/** Limite de slides do carrossel do Instagram. */
export const CAROUSEL_MAX_SLIDES = 10;

/** Máximo de caracteres por slide de corpo (acima disso, quebra em outro slide). */
export const SLIDE_BODY_MAX_CHARS = 200;

// Guardas do prefetch da imagem de fundo (robustez — imagem ruim não quebra).
export const IMAGE_FETCH_TIMEOUT_MS = 8_000;
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/**
 * Formatos de raster que o resvg (via Satori) decodifica de forma confiável
 * ao embutir a imagem de fundo como data URI. `webp`/`avif` (comuns em CDNs de
 * notícias — inclusive em itens vindos de busca por API) não têm decoder
 * garantido no resvg: em vez de falhar, o layer sai corrompido/em branco por
 * cima do texto ("capa quebrada"). Fora desta lista, cai para fundo sólido.
 */
export const SUPPORTED_BACKGROUND_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
]);

/** Estilo visual padrão (DEC-030) — o layout original "terminal editorial". */
export const DEFAULT_TEMPLATE_STYLE: TemplateStyle = "terminal";

/**
 * Catálogo dos estilos visuais (DEC-030), na ordem em que aparecem na UI.
 * `name`/`description` são textos de tela; o layout vive em
 * `src/services/rendering/styles/`.
 */
export const TEMPLATE_STYLES: readonly {
  id: TemplateStyle;
  name: string;
  description: string;
}[] = [
  {
    id: "terminal",
    name: "Terminal",
    description:
      "Escuro e preciso, com rótulos em fonte de código. A identidade original da marca.",
  },
  {
    id: "editorial",
    name: "Editorial",
    description:
      "Papel claro com cara de revista. A foto da notícia entra em bloco na capa, sem véu.",
  },
  {
    id: "manchete",
    name: "Manchete",
    description:
      "Alto impacto: capa, números e fechamento em bloco de cor da categoria. Para notícias fortes.",
  },
  {
    id: "didatico",
    name: "Didático",
    description:
      "Cartões claros numerados como passos de uma explicação. Ideal para conceitos e tutoriais.",
  },
  {
    id: "minimal",
    name: "Minimal",
    description:
      "Branco, muito respiro e barra de progresso. Deixa o texto falar sozinho.",
  },
  {
    id: "aurora",
    name: "Aurora",
    description:
      "Escuro com brilhos da cor da categoria e conteúdo em cartão de vidro. Cara de produto de tecnologia.",
  },
  {
    id: "jornal",
    name: "Jornal",
    description:
      "Linguagem de portal de notícias: foto ocupando a capa, etiqueta de editoria e faixa da marca.",
  },
  {
    id: "post",
    name: "Post",
    description:
      "Cada slide vira um cartão de publicação com avatar, nome e @. Tom de conversa, muito lido no feed.",
  },
  {
    id: "suico",
    name: "Suíço",
    description:
      "Grade tipográfica rígida, numeral gigante e um único bloco de cor. Autoridade pela ordem.",
  },
  {
    id: "noturno",
    name: "Noturno",
    description:
      "Revista de luxo à noite: fundo escuro, moldura fina e títulos serifados com itálico. Para análises e perfis.",
  },
  {
    id: "cartaz",
    name: "Cartaz",
    description:
      "Pôster geométrico com formas chapadas que mudam a cada slide e manchete em caixa-alta. Para parar o polegar.",
  },
  {
    id: "infografico",
    name: "Infográfico",
    description:
      "Os números viram gráfico: porcentagem em waffle e comparação em barras na mesma escala. Para notícias com dados.",
  },
];

export const TEMPLATE_STYLE_IDS = TEMPLATE_STYLES.map((s) => s.id) as [
  TemplateStyle,
  ...TemplateStyle[],
];

/** Estilo válido? (dados vindos do banco/URL). */
export function isTemplateStyle(value: unknown): value is TemplateStyle {
  return (
    typeof value === "string" &&
    (TEMPLATE_STYLE_IDS as readonly string[]).includes(value)
  );
}
