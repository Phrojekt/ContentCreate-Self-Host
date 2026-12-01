/**
 * Detecção heurística de vazamento de idioma (R0 — DEC-016). Núcleo puro e
 * testável: sem I/O, sem chamada de LLM. Não tenta ser um detector de idioma
 * geral — é um gate específico contra o modo de falha observado em produção:
 * o LLM copia um trecho da fonte (em inglês) ou deixa uma citação sem
 * traduzir, apesar de R0 mandar tudo em PT-BR.
 *
 * Três sinais, do mais ao menos geral:
 * 1. palavras funcionais do inglês ("the", "would", "they"…) — frases inteiras;
 * 2. léxico de notícia (verbos/substantivos que o português não usa:
 *    "countersues", "launches", "lawsuit"…) — UMA palavra solta já é vazamento
 *    (o caso "OpenAI countersues Apple" copiado da manchete da fonte);
 * 3. avaliação por FRASE e por CITAÇÃO, não só pelo slide inteiro — uma
 *    citação de 25 palavras em inglês não pode se diluir num slide de 90.
 *
 * O léxico NÃO inclui anglicismos consagrados no português de tecnologia
 * ("startup", "software", "prompt", "benchmark", "streaming", "chip"…).
 */
const STRONG_ENGLISH_WORDS = [
  "the",
  "and",
  "with",
  "this",
  "that",
  "from",
  "have",
  "been",
  "were",
  "their",
  "about",
  "which",
  "will",
  "would",
  "could",
  "into",
  "some",
  "such",
  "other",
  "these",
  "those",
  "what",
  "your",
  "they",
  "when",
  "where",
  "because",
  "however",
  "according",
  "announced",
  "released",
  "researchers",
  "company",
  // Ampliação (DEC-031): comuns em citações e frases copiadas da fonte.
  "but",
  "was",
  "has",
  "had",
  "not",
  "you",
  "are",
  "its",
  "than",
  "then",
  "them",
  "there",
  "here",
  "just",
  "only",
  "more",
  "most",
  "over",
  "after",
  "before",
  "between",
  "while",
  "through",
  "being",
  "does",
  "did",
  "our",
  "who",
  "how",
  "why",
  "his",
  "her",
  "she",
  "him",
  "any",
  "never",
  "every",
  "should",
  "might",
  "instead",
  "quite",
  "thought",
  "young",
  "minds",
  "leave",
] as const;

/**
 * Léxico de notícia em inglês que NÃO existe (ou não é usado) em português.
 * Uma única ocorrência, em qualquer campo, é vazamento de idioma.
 */
const ENGLISH_NEWS_LEXICON = [
  // verbos de manchete (3ª pessoa e passado)
  "sues",
  "sued",
  "suing",
  "countersues",
  "countersued",
  "countersuit",
  "launches",
  "launched",
  "unveils",
  "unveiled",
  "raises",
  "raised",
  "acquires",
  "acquired",
  "announces",
  "reveals",
  "revealed",
  "warns",
  "warned",
  "says",
  "said",
  "faces",
  "faced",
  "hires",
  "hired",
  "backs",
  "backed",
  "claims",
  "claimed",
  "alleges",
  "alleged",
  "accuses",
  "accused",
  "buys",
  "bought",
  "sells",
  "sold",
  "adds",
  "added",
  "gets",
  "got",
  "makes",
  "made",
  "takes",
  "took",
  "shows",
  "showed",
  "brings",
  "brought",
  "opens",
  "opened",
  "beats",
  "drops",
  "dropped",
  "cuts",
  "pushes",
  "pushed",
  "lands",
  "wins",
  "loses",
  "lost",
  "joins",
  "joined",
  "leaves",
  "leaked",
  "expands",
  "expanded",
  "rolls",
  "teams",
  "partners",
  "files",
  "filed",
  "seeks",
  "sought",
  "plans",
  "planned",
  "aims",
  "targets",
  "slams",
  "slammed",
  "rejects",
  "rejected",
  "blocks",
  "blocked",
  "bans",
  "banned",
  "fires",
  "fired",
  "quits",
  "steps",
  // substantivos e adjetivos de notícia
  "lawsuit",
  "lawsuits",
  "countersuit",
  "employees",
  "employee",
  "workers",
  "court",
  "judge",
  "jury",
  "ruling",
  "filing",
  "hiring",
  "funding",
  "revenue",
  "earnings",
  "profits",
  "shares",
  "breakthrough",
  "crackdown",
  "rivals",
  "billion",
  "million",
  "trillion",
  "former",
  "latest",
  "amid",
  "despite",
  "among",
  "against",
  "behind",
  "inside",
  "ahead",
  "following",
  "worth",
  "stake",
  "bid",
  "probe",
  "claims",
  "talks",
  "trap",
  "secrets",
  "secret",
  "stolen",
  "steal",
  "poach",
  "poaching",
] as const;

/**
 * Palavras do léxico que também são nome/termo válido em contextos comuns de
 * tecnologia e por isso só valem como vazamento quando minúsculas no meio do
 * texto (nunca como parte de nome próprio em maiúscula).
 */
const LOWERCASE_ONLY = new Set([
  "made",
  "said",
  "got",
  "trap",
  "shares",
  "steps",
  "files",
  "teams",
  "talks",
  "leaves",
  "lands",
  "plans",
  "makes",
  "cuts",
  "opens",
  "partners",
  "targets",
  "rivals",
  "worth",
  "stake",
  "bid",
  "probe",
  "court",
  "former",
  "latest",
  "behind",
  "inside",
  "ahead",
  "among",
  "adds",
  "gets",
  "wins",
  "drops",
  "fires",
  "blocks",
  "bans",
  "aims",
  "backs",
  "hires",
  "faces",
  "shows",
  "brings",
  "takes",
  "pushes",
  "rolls",
  "joins",
  "buys",
  "sells",
  "loses",
  "seeks",
  "raises",
]);

/**
 * Nomes de países/regiões que o modelo às vezes deixa na grafia inglesa.
 * Troca determinística (sem LLM) — usada pela higienização.
 */
const NAME_FIXES: [RegExp, string][] = [
  [/\b(em|Em) California\b/g, "na Califórnia"], // preposição + artigo
  // "Hotel California" é título de música: não traduz.
  [/(?<!Hotel )\bCalifornia\b/g, "Califórnia"],
  [/\bUnited States\b/g, "Estados Unidos"],
  [/\bUnited Kingdom\b/g, "Reino Unido"],
  [/\bEuropean Union\b/g, "União Europeia"],
  [/\bGermany\b/g, "Alemanha"],
  [/\bFrance\b/g, "França"],
  [/\bJapan\b/g, "Japão"],
  [/\bBrazil\b/g, "Brasil"],
  [/\bSpain\b/g, "Espanha"],
  [/\bItaly\b/g, "Itália"],
  [/\bSouth Korea\b/g, "Coreia do Sul"],
  [/\bEurope\b/g, "Europa"],
];

/**
 * Correções determinísticas de português: "AI" isolado vira "IA" (a sigla em
 * português) e nomes de lugares na grafia inglesa voltam ao português.
 *
 * "AI" faz parte do NOME de várias empresas e produtos ("Publish AI",
 * "Mistral AI", "Google AI", "AI Overview"): só é trocado quando o contexto
 * mostra que é a sigla comum — vem depois de palavra em minúscula ("vídeos
 * AI", "das AI") ou abre uma frase seguida de minúscula ("AI generativa").
 * Depois ou antes de palavra com inicial maiúscula é nome próprio: fica.
 */
export function fixKnownEnglishTerms(text: string): string {
  let out = text.replace(
    /(^|[\s(“"'‘])AI(?![\p{L}\p{N}_@#/-])/gu,
    (match, lead: string, offset: number, whole: string) => {
      const before = whole.slice(0, offset + lead.length).trimEnd();
      const after = whole.slice(offset + match.length);
      const prev = /([\p{L}\p{N}]+)[^\p{L}\p{N}]*$/u.exec(before)?.[1] ?? "";
      const next = /^[^\p{L}\p{N}]*([\p{L}\p{N}]+)/u.exec(after)?.[1] ?? "";
      const upper = (w: string) =>
        w.length > 0 && w === w.toUpperCase() && /\p{L}/u.test(w);
      const cap = (w: string) => /^\p{Lu}/u.test(w);
      // Dentro de texto todo em maiúsculas (eyebrow) não dá para saber: mantém.
      if (upper(prev) || upper(next)) return match;
      // Nome próprio: vizinho com inicial maiúscula ("Publish AI", "AI Overview").
      if (cap(prev) || cap(next)) return match;
      return `${lead}IA`;
    },
  );
  for (const [re, pt] of NAME_FIXES) out = out.replace(re, pt);
  return out;
}

const words = (text: string): string[] =>
  text.trim().split(/\s+/).filter(Boolean);

/** Conta ocorrências de palavras fortemente inglesas (fronteira de palavra, case-insensitive). */
export function countEnglishMarkers(text: string): number {
  const normalized = text.toLowerCase();
  let count = 0;
  for (const word of STRONG_ENGLISH_WORDS) {
    // `\b` do JS não entende acentos ("notícias" casaria "not"): a fronteira
    // aqui é "não ter letra (Unicode) colada".
    const matches = normalized.match(
      new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "gu"),
    );
    if (matches) count += matches.length;
  }
  return count;
}

/**
 * Palavras do léxico de notícia encontradas (distintas, minúsculas). Para as
 * palavras ambíguas (`LOWERCASE_ONLY`) só conta a ocorrência escrita em
 * minúsculas — "Teams" (produto) e "Check Point" (empresa) não disparam.
 */
export function findEnglishWords(text: string): string[] {
  const lexicon = new Set<string>(ENGLISH_NEWS_LEXICON);
  const found = new Set<string>();
  for (const raw of words(text)) {
    const bare = raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
    if (!bare) continue;
    const lower = bare.toLowerCase();
    if (!lexicon.has(lower)) continue;
    if (LOWERCASE_ONLY.has(lower) && bare !== lower) continue;
    found.add(lower);
  }
  return [...found];
}

/** Frases do texto (corta só em pontuação final seguida de espaço). */
function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|[\n"“”]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * `true` quando a proporção de marcadores ingleses sobre o total de palavras
 * é alta o bastante para não ser ruído (nome próprio, sigla, etc.). Textos
 * curtos (< 6 palavras) não são avaliados na proporção global — mas uma FRASE
 * com marcadores concentrados é avaliada à parte (citação dentro de slide).
 */
export function looksLikeEnglish(text: string): boolean {
  const ws = words(text);
  if (ws.length >= 6 && countEnglishMarkers(text) / ws.length >= 0.08) {
    return true;
  }
  return sentencesOf(text).some((s) => {
    const n = words(s).length;
    if (n < 5) return false;
    const hits = countEnglishMarkers(s);
    return hits >= 3 || (hits >= 2 && hits / n >= 0.25);
  });
}

export type LeakKind = "text" | "quote" | "short";

export interface EnglishLeak {
  leaked: boolean;
  /** Palavras do léxico + (quando a frase inteira é inglesa) um trecho dela. */
  evidence: string[];
}

/**
 * Veredito de vazamento de inglês para UM trecho:
 * - qualquer palavra do léxico de notícia → vazamento (em qualquer tipo);
 * - `looksLikeEnglish` (proporção global ou frase concentrada);
 * - `quote`: citação com 2+ marcadores já é inglês (é texto corrido de fala);
 * - `short` (título, gancho, rótulo): 1 marcador já basta quando o trecho tem
 *   poucas palavras — "Apple set a trap" não tem como ser português.
 */
export function englishLeak(
  text: string,
  kind: LeakKind = "text",
): EnglishLeak {
  const evidence = findEnglishWords(text);
  let leaked = evidence.length > 0;
  const markers = countEnglishMarkers(text);

  if (!leaked && looksLikeEnglish(text)) leaked = true;
  if (!leaked && kind === "quote" && words(text).length >= 4 && markers >= 2) {
    leaked = true;
  }
  if (!leaked && kind === "short" && words(text).length >= 3 && markers >= 1) {
    leaked = true;
  }
  if (leaked && evidence.length === 0) {
    const first = sentencesOf(text).find((s) => countEnglishMarkers(s) > 0);
    if (first) evidence.push(first.slice(0, 60));
  }
  return { leaked, evidence };
}
