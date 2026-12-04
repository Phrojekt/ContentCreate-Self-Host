// Contratos do Bloco 3 (Geração de Design). O template recebe APENAS `PostData`
// — separação conteúdo/layout (DEC-009). Mudanças aqui afetam o renderer e o
// pacote final; devem ser deliberadas.

import type { SlideContent, SlideType } from "./draft";

/** Formato do post. Mapeado para dimensões em `src/constants/rendering.ts`. */
export type PostFormat = "square" | "portrait";

/** Identificador de variante de template (paleta + mood). */
/**
 * Identificador da categoria/variante do post (paleta + rótulo). Desde a
 * DEC-028 as categorias são configuráveis: além de "default", vale qualquer id
 * criado na Identidade. Os 4 de fábrica: default | breaking | data | business.
 */
export type TemplateVariant = string;

/**
 * Estilo visual do post (DEC-030) — a FAMÍLIA de layout, independente da
 * categoria (que só troca a cor de destaque). Todos desenham os mesmos 6
 * arquétipos com os mesmos dados; muda a abordagem visual.
 *   - terminal:  escuro, "terminal editorial de dados" (o original, DEC-015)
 *   - editorial: papel claro, cara de revista; foto em bloco na capa
 *   - manchete:  alto impacto; capa e números em bloco de cor da categoria
 *   - didatico:  cartão claro sobre fundo tingido, passo a passo numerado
 *   - minimal:   branco, muito respiro, barra de progresso estilo stories
 *   - aurora:    escuro com brilhos da cor da categoria e cartão de vidro
 *   - jornal:    portal de notícias — foto de capa, tarja e faixa da marca
 *   - post:      cada slide é um cartão de publicação com avatar e @
 *   - suico:     grade tipográfica rígida, numeral gigante, um bloco de cor
 *   - noturno:   revista de luxo escura, serifada (Fraunces), moldura fina
 *   - cartaz:    pôster geométrico, Space Grotesk, formas chapadas
 *   - infografico: números viram gráfico (waffle de %, barras proporcionais)
 */
export type TemplateStyle =
  | "terminal"
  | "editorial"
  | "manchete"
  | "didatico"
  | "minimal"
  | "aurora"
  | "jornal"
  | "post"
  | "suico"
  | "noturno"
  | "cartaz"
  | "infografico";

/**
 * Tokens de design que o template consome (vêm de `config/`, não de `src/`).
 * Brand guide (docs/brand-guide-carrossel.md sec 3): `background`, `surface`,
 * `grid`, `title` e `muted` são FIXOS entre variantes; só `accent` muda.
 */
export interface RenderTheme {
  fontFamily: string;
  brand: string;
  /** Rótulo da categoria no slide ("[ RÓTULO ]"). Ausente → rótulo de fábrica. */
  categoryLabel?: string;
  colors: {
    background: string;
    /** Painel/coluna em slides de comparação; nunca cobre o slide inteiro. */
    surface: string;
    /** Hairlines (linhas de 1px), divisores. */
    grid: string;
    title: string;
    muted: string;
    accent: string;
    overlay: string;
    /**
     * Tons CLAROS (DEC-030) — usados pelos estilos de fundo claro (Editorial,
     * Didático, Minimal, Jornal, Post, Suíço, Revista, Infográfico, Cartaz).
     * Opcionais: ausentes → padrão de fábrica (`lightTones` no template-kit).
     */
    paper?: string;
    ink?: string;
    inkMuted?: string;
  };
}

/**
 * Tudo (e só) o que o template precisa para desenhar um slide.
 * Sem referência a notícia/Draft — o layout não conhece a origem do conteúdo.
 */
export interface PostData {
  /** Manchete curta (o template ajusta o corpo ao tamanho — robustez). */
  shortTitle: string;
  /** Nome da fonte a creditar (DEC-008). O template prefixa "Fonte:". */
  sourceCredit: string;
  /** Data já formatada para exibição (ex.: "17 de junho de 2026"). */
  date: string;
  /** Imagem de fundo opcional. Ausente/ruim → fundo sólido (layout não quebra). */
  backgroundImageUrl?: string;
  /**
   * Foto de apoio de um slide de CONTEXTO (DEC-037): faixa no topo do miolo.
   * Ausente/ruim → o slide sai só com texto (layout não quebra).
   */
  supportImageUrl?: string;
  /**
   * A foto deste slide foi escolhida à mão na edição (inclusive "sem foto"):
   * a distribuição automática da galeria não mexe nele.
   */
  photoLocked?: boolean;
  /**
   * Texto de corpo do slide (carrossel). Quando presente, o template desenha um
   * slide de CORPO (manchete vira chapéu pequeno, o `body` ocupa o centro); sem
   * `body` é um slide de CAPA. Ausente em post único → mantém o layout atual.
   */
  body?: string;
  /**
   * Gancho curto do slide de corpo, exibido em destaque acima do `body`. Dá
   * hierarquia e ritmo de leitura (evita o efeito "recorte"). Ausente → o slide
   * mostra só o parágrafo (layout não quebra).
   */
  lead?: string;
  /**
   * Posição no carrossel (1-based). Quando presente, o template mostra o
   * contador "i/total" e o "arraste →" nos slides que não são o último.
   */
  position?: { index: number; total: number };
  /**
   * Variante de template (paleta de cores). Determinada automaticamente pelo
   * conteúdo (tema-seletor) antes de renderizar. Ausente → "default".
   */
  variant?: TemplateVariant;
  /** Estilo visual (DEC-030). Ausente → "terminal" (layout original). */
  style?: TemplateStyle;
  /** @ do perfil — assinatura dos estilos que mostram autoria (didático). */
  handle?: string;
  /**
   * Primeira frase da legenda, usada como sub-manchete na capa. Ausente → só o
   * shortTitle é exibido (não quebra o layout).
   */
  teaser?: string;
  /**
   * Hashtags exibidas como chips no último slide do carrossel (ou post único).
   * No máximo 5 são renderizadas para evitar overflow.
   */
  hashtags?: string[];
  /**
   * Arquétipo do slide (brand guide sec 6). Ausente → inferido: sem `body` é
   * capa; com `body` é contexto. Rascunhos antigos continuam renderizando.
   */
  slideType?: SlideType;
  /** Rótulo Mono uppercase específico do slide — ex.: "O QUE ACONTECEU". */
  eyebrow?: string;
  /** Dados do arquétipo Estatística (número gigante + rótulo + apoio). */
  stat?: SlideContent["stat"];
  /** Dados do arquétipo Comparação (duas colunas antes/depois ou X vs Y). */
  comparison?: SlideContent["comparison"];
  /** Dados do arquétipo Citação (texto + nome + cargo reais da matéria). */
  quote?: SlideContent["quote"];
}

/** Imagem renderizada (saída do renderer). */
export interface PostImage {
  /** PNG já rasterizado. */
  buffer: Buffer;
  width: number;
  height: number;
  format: PostFormat;
}

/**
 * Saída vetorial do renderer (DEC-029 — exportação em outros formatos).
 * `svg` é o SVG gerado pelo Satori antes de rasterizar — a base da exportação
 * editável (SVG abre como vetor no Figma/Illustrator). `pixels` é o RGBA
 * cru do PNG já rasterizado (sem reencode), usado para a camada de fundo do
 * PSD sem precisar de `canvas`/`node-canvas`.
 */
export interface PostVector extends PostImage {
  svg: string;
  pixels: Buffer;
}

/** Pacote final do Bloco 3: imagem(ns) + legenda + hashtags, pronto p/ revisão. */
export interface PostPackage {
  /** 1 imagem (post único) ou até 10 (carrossel). */
  images: PostImage[];
  caption: string;
  hashtags: string[];
  format: PostFormat;
}

export interface RenderOptions {
  format?: PostFormat;
}

/**
 * Fronteira de I/O da renderização (DEC-005). Implementações: `SatoriRenderer`
 * (Satori→SVG→PNG) agora; Playwright depois, se precisar de CSS completo.
 */
export interface PostRenderer {
  readonly id: string;
  render(data: PostData, options?: RenderOptions): Promise<PostImage>;
  /**
   * Variante vetorial, para exportação em outros formatos (SVG/PDF/PSD —
   * DEC-029). Opcional: ausente → só PNG (exportação multi-formato fica fora
   * do ar para esse renderer, sem quebrar nada que já existe).
   */
  renderVector?(data: PostData, options?: RenderOptions): Promise<PostVector>;
}
