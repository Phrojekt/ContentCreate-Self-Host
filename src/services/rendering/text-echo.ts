// Ecos de texto no carrossel. O modelo costuma repetir a mesma frase em
// camadas vizinhas: a manchete da capa volta como subtítulo (1ª frase da
// legenda), como gancho do 1º ou do último slide, e o gancho às vezes é só a
// 1ª frase do próprio parágrafo. Na tela isso vira "Título X / subtítulo X".
// Aqui medimos o eco por palavras de conteúdo (sem acento, sem palavras
// vazias) para a montagem dos slides descartar a camada repetida. Puro.

const STOP = new Set(
  (
    "a o os as de da do das dos e em no na nos nas um uma uns umas para por com sem que se ao aos " +
    "sao foi ser esta estao como mais menos mas ou sua seu suas seus isso este essa esse pela pelo " +
    "pelas pelos ja nao sim tambem entre sobre apos ate quando onde qual quais the and of to in for on with is are"
  ).split(" "),
);

/** Palavras de conteúdo normalizadas (minúsculas, sem acento, ≥3 letras ou com dígito). */
export function contentWords(value: string): string[] {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9%]+/)
    .filter((w) => w && !STOP.has(w) && (w.length >= 3 || /\d/.test(w)));
}

/** Fração das palavras de `a` que aparecem em `b` (0 quando `a` não tem conteúdo). */
export function coverage(a: string, b: string): number {
  const wa = new Set(contentWords(a));
  if (wa.size === 0) return 0;
  const wb = new Set(contentWords(b));
  let hit = 0;
  for (const w of wa) if (wb.has(w)) hit++;
  return hit / wa.size;
}

/** Mínimo de palavras de conteúdo para chamar de eco (evita "IA" × "IA"). */
const MIN_WORDS = 2;
const ECHO = 0.75;

/**
 * `a` e `b` dizem a mesma coisa: o menor dos dois está quase todo contido no
 * outro ("Telegram lança feed" × "Telegram lança feed sem algoritmo viciante").
 */
export function isEcho(a: string, b: string): boolean {
  const na = new Set(contentWords(a)).size;
  const nb = new Set(contentWords(b)).size;
  if (Math.min(na, nb) < MIN_WORDS) return false;
  return na <= nb ? coverage(a, b) >= ECHO : coverage(b, a) >= ECHO;
}

const SENTENCE_RE = /[^.!?]+[.!?]*["”)]?/g;

export function sentencesOf(value: string): string[] {
  return (value.match(SENTENCE_RE) ?? []).map((s) => s.trim()).filter(Boolean);
}

/**
 * O gancho só repete o começo do parágrafo. Mais rígido que `isEcho`: um
 * gancho que RESUME a 1ª frase é o normal de manchete/lide e fica; só sai o
 * que é a própria frase (começa igual ou tem ≥ 90% das palavras dela).
 */
export function leadEchoesBody(lead: string, body: string): boolean {
  const first = sentencesOf(body)[0] ?? "";
  const leadWords = contentWords(lead);
  if (leadWords.length < 3 || !first) return false;
  const firstWords = contentWords(first);
  const prefix = leadWords.every((w, i) => firstWords[i] === w);
  return prefix || coverage(lead, first) >= 0.9;
}

/**
 * Subtítulo da capa: a 1ª frase da legenda que NÃO repete a manchete (olha
 * as 3 primeiras). Nenhuma serve → sem subtítulo.
 */
export function pickTeaser(
  title: string,
  caption: string,
  maxChars = 180,
): string {
  for (const s of sentencesOf(caption).slice(0, 3)) {
    if (isEcho(s, title)) continue;
    // "Frase 1: ..." e afins: rótulo de rascunho que vazou do modelo.
    const clean = s.replace(/^frase\s*\d+\s*:\s*/i, "").trim();
    if (!clean) continue;
    return clean.length > maxChars ? `${clean.slice(0, maxChars - 3)}…` : clean;
  }
  return "";
}
