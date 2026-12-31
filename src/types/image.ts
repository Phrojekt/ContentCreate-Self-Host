// Contratos da camada de imagem do post (DEC-034).
// A imagem da capa é CONTEÚDO (vem da notícia), não layout: o template só a
// encaixa. Por isso ela é escolhida e validada na esteira, antes do render.

/** De onde a URL candidata veio — pesa na pontuação (og:image é a mais curada). */
export type ImageOrigin =
  | "og" // <meta property="og:image">
  | "jsonld" // JSON-LD "image" do artigo
  | "twitter" // <meta name="twitter:image">
  | "feed" // enclosure / media:content / media:thumbnail do RSS, imagem da API
  | "article" // <img> dentro do <article>
  | "link" // <link rel="image_src">
  | "generated" // ilustração gerada por IA local (DEC-042)
  | "stock" // foto de banco gratuito, tratada (DEC-043)
  | "upload"; // foto enviada pelo dono (DEC-047)

/** Uma imagem candidata a capa, ainda NÃO baixada/validada. */
export interface ImageCandidate {
  url: string;
  origin: ImageOrigin;
  /** Texto alternativo/legenda (sinal de relevância com a manchete). */
  alt?: string;
  /** Dimensões declaradas pela página/feed (dica; a verdade vem dos bytes). */
  width?: number;
  height?: number;
}

/** Formato real detectado pelos bytes ("magic numbers") — nunca pela extensão. */
export type ImageFormat =
  | "jpeg"
  | "png"
  | "gif"
  | "webp"
  | "avif"
  | "heic"
  | "svg"
  | "bmp"
  | "ico"
  | "unknown";

/** Formatos que o renderer (Satori → resvg) decodifica com segurança. */
export type RasterFormat = "jpeg" | "png" | "gif";

/** Imagem escolhida para a capa — validada (bytes, dimensões, adequação). */
export interface PostImageChoice {
  url: string;
  origin: ImageOrigin;
  format: RasterFormat;
  width: number;
  height: number;
  bytes: number;
  /** 0–100: origem + resolução + proporção + relevância com a manchete. */
  score: number;
  /** 0–1: sobreposição de termos (alt/arquivo × manchete). */
  relevance: number;
  /** Parecer do juiz visual, quando houver (`ImageJudge`). */
  judgeReason?: string;
  /** Texto alternativo da página (casa a foto com o slide certo — DEC-037). */
  alt?: string;
  /** Crédito da foto de banco ("Foto: Fulano / Pexels (Licença Pexels)") — DEC-043. */
  credit?: string;
  /** Página da foto no banco (conferência da licença). */
  sourcePage?: string;
  /** Licença da foto de banco. */
  license?: string;
}

/** Resultado da seleção: a escolhida (ou nenhuma) + por que as outras caíram. */
export interface ImageSelection {
  chosen: PostImageChoice | null;
  /**
   * Outras fotos válidas da matéria (paisagem, sem repetir a capa), para os
   * slides internos (DEC-037). Ordem de nota; no máximo `GALLERY_MAX`.
   */
  gallery: PostImageChoice[];
  rejected: { url: string; reason: string }[];
  /** Id do juiz visual usado, se algum. */
  judge?: string;
}
