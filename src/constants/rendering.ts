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
 * Formatos de raster que o resvg (via Satori) decodifica de forma confiável:
 * JPEG, PNG e GIF (lista em `services/imagery/image-policy.ts`). `webp`/`avif`
 * (comuns em CDNs de notícias) não têm decoder garantido no resvg: o layer sai
 * corrompido/em branco por cima do texto. O formato é sempre lido pelos BYTES.
 *
 * `Accept` enviado ao baixar imagens (seleção E render). Sem `image/webp` nem
 * `image/avif`: CDNs que negociam formato pelo cabeçalho devolvem JPEG/PNG na
 * mesma URL — muitas "imagens webp" viram válidas só por pedir direito.
 */
export const IMAGE_ACCEPT_HEADER = "image/jpeg,image/png,image/gif;q=0.9";

// ─── Camada de qualidade da imagem da capa (DEC-034) ───────────────────────
/** Resolução mínima: abaixo disso a foto fica borrada esticada a 1080px. */
/** Foto enviada pelo dono (DEC-047) — é reduzida e regravada no servidor. */
export const UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export const IMAGE_MIN_WIDTH = 600;
export const IMAGE_MIN_HEIGHT = 315;
/** Proporção (largura/altura) aceitável — fora disso o recorte perde o assunto. */
export const IMAGE_MIN_ASPECT = 0.5;
export const IMAGE_MAX_ASPECT = 2.4;
/** Proporção ideal para os recortes da capa (entre 1:1/4:5 e o 16:9 das fotos). */
export const IMAGE_TARGET_ASPECT = 1.33;
/** Abaixo disso é ícone, placeholder ou pixel de rastreio. */
export const IMAGE_MIN_BYTES = 8 * 1024;
/** Nota mínima (0–100) para a imagem entrar na capa. */
export const IMAGE_MIN_SCORE = 40;
/** Quantas candidatas no máximo baixar por notícia (custo de rede). */
export const IMAGE_MAX_PROBES = 5;
/** Quantas candidatas no máximo mandar ao juiz visual (custo de LLM). */
export const IMAGE_MAX_JUDGED = 2;

// ─── Fotos nos slides internos (DEC-037) ───────────────────────────────────
/** Fotos de apoio por carrossel (além da capa) — mais que isso vira álbum. */
export const GALLERY_MAX = 3;
/** Só paisagem: a faixa é larga, retrato perderia o assunto no recorte. */
export const GALLERY_MIN_ASPECT = 1.2;
/** Altura da faixa de foto no slide de contexto (px), por formato. */
export const SUPPORT_PHOTO_HEIGHT = { square: 230, portrait: 360 } as const;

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
