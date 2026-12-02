// Guarda de ANOS (R1 — DEC-032). Modelos de linguagem "acham" que ainda estão
// no ano do fim do seu treinamento e escrevem "em 2024" em notícias de hoje, ou
// inventam um ano que não está na matéria. Regra: todo ano de 4 dígitos que
// aparece no post precisa estar LITERALMENTE no texto-fonte, ou ser o ano de
// hoje / o ano de publicação da notícia (aí é a própria referência temporal).
// Puro e testável.

const YEAR_RE = /(?<![\d.,/-])(19\d{2}|20\d{2})(?!\d)/g;

/** Anos (distintos) citados no texto. */
export function yearsIn(text: string): string[] {
  return [...new Set([...text.matchAll(YEAR_RE)].map((m) => m[1]!))];
}

export interface YearContext {
  /** Hoje (default: agora). */
  today?: Date;
  /** Data de publicação da notícia (o ano dela também é referência válida). */
  publishedAt?: Date;
}

/**
 * Anos que aparecem no post mas não têm lastro: não estão na fonte e não são
 * o ano de hoje nem o da publicação. Vazio = tudo certo.
 */
export function unsupportedYears(
  postText: string,
  sourceText: string,
  ctx: YearContext = {},
): string[] {
  const allowed = new Set<string>(yearsIn(sourceText));
  allowed.add(String((ctx.today ?? new Date()).getFullYear()));
  if (ctx.publishedAt) allowed.add(String(ctx.publishedAt.getFullYear()));
  return yearsIn(postText).filter((y) => !allowed.has(y));
}
