// Fidelidade de QUANTIDADES (R1 — DEC-033). Caso real: a matéria dizia "pelo
// menos seis semanas" e o post saiu "adia por 6 meses". O número bate, a
// unidade não — e nenhum verificador olhava isso. Aqui comparamos pares
// (número, unidade) do post com os da fonte, em PT e EN, com número escrito
// por extenso ou em dígitos. Puro e testável.

export type UnitFamily = "time" | "scale";

/** Unidade canônica de cada palavra (PT e EN). */
const UNITS: Record<string, { unit: string; family: UnitFamily }> = {};
const def = (words: string[], unit: string, family: UnitFamily) => {
  for (const w of words) UNITS[w] = { unit, family };
};
def(["segundo", "segundos", "second", "seconds"], "segundo", "time");
def(["minuto", "minutos", "minute", "minutes"], "minuto", "time");
def(["hora", "horas", "hour", "hours"], "hora", "time");
def(["dia", "dias", "day", "days"], "dia", "time");
def(["semana", "semanas", "week", "weeks"], "semana", "time");
def(["mes", "meses", "month", "months"], "mês", "time");
def(["trimestre", "trimestres", "quarter", "quarters"], "trimestre", "time");
def(["ano", "anos", "year", "years"], "ano", "time");
def(["mil", "thousand", "thousands"], "mil", "scale");
def(["milhao", "milhoes", "mi", "million", "millions"], "milhão", "scale");
def(["bilhao", "bilhoes", "bi", "billion", "billions"], "bilhão", "scale");
def(
  ["trilhao", "trilhoes", "tri", "trillion", "trillions"],
  "trilhão",
  "scale",
);

/** Números por extenso (PT e EN) — o que aparece em notícia na prática. */
const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  one: 1,
  a: 1,
  dois: 2,
  duas: 2,
  two: 2,
  tres: 3,
  three: 3,
  quatro: 4,
  four: 4,
  cinco: 5,
  five: 5,
  seis: 6,
  six: 6,
  sete: 7,
  seven: 7,
  oito: 8,
  eight: 8,
  nove: 9,
  nine: 9,
  dez: 10,
  ten: 10,
  onze: 11,
  eleven: 11,
  doze: 12,
  twelve: 12,
  quinze: 15,
  fifteen: 15,
  vinte: 20,
  twenty: 20,
  trinta: 30,
  thirty: 30,
  cem: 100,
  hundred: 100,
};

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function toNumber(token: string): number | null {
  if (token in NUMBER_WORDS) return NUMBER_WORDS[token]!;
  if (!/^\d/.test(token)) return null;
  // "2,3" (PT) e "2.3" (EN) são decimais; "2.300" / "2,300" com 3 dígitos é milhar.
  let t = token;
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, "");
  else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export interface Quantity {
  value: number;
  unit: string;
  family: UnitFamily;
  /** Trecho como apareceu no texto (para a mensagem). */
  text: string;
}

/**
 * Pares (número, unidade): número em dígitos ou por extenso seguido da
 * unidade, admitindo um "de" no meio ("6 bilhões de", "seis semanas").
 * Palavras ambíguas sozinhas ("a", "um") só valem antes de unidade de tempo.
 */
export function quantitiesIn(text: string): Quantity[] {
  const tokens = norm(text)
    .replace(/(\d)\s*%/g, "$1%")
    .split(/[^a-z0-9.,%]+/)
    .map((t) => t.replace(/[.,]+$/, ""))
    .filter(Boolean);
  const out: Quantity[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const n = toNumber(tokens[i]!);
    if (n === null) continue;
    let j = i + 1;
    if (tokens[j] === "de" || tokens[j] === "of") j++;
    const u = UNITS[tokens[j] ?? ""];
    if (!u) continue;
    const word = tokens[i]!;
    if (
      (word === "a" || word === "um" || word === "uma") &&
      u.family !== "time"
    ) {
      continue;
    }
    out.push({
      value: n,
      unit: u.unit,
      family: u.family,
      text: `${tokens[i]} ${tokens.slice(i + 1, j + 1).join(" ")}`,
    });
  }
  return out;
}

export interface QuantityMismatch {
  /** Como saiu no post ("6 meses"). */
  post: string;
  /** Como está na fonte ("six weeks"). */
  source: string;
}

/**
 * Quantidades do post cujo NÚMERO aparece na fonte com OUTRA unidade da mesma
 * família e nunca com a unidade do post — o "6 semanas" virando "6 meses",
 * "2 milhões" virando "2 bilhões". Número que não está na fonte não entra aqui
 * (pode ser conversão legítima); a troca de unidade é sempre erro.
 */
export function quantityMismatches(
  postText: string,
  sourceText: string,
): QuantityMismatch[] {
  const src = quantitiesIn(sourceText);
  const seen = new Set<string>();
  const out: QuantityMismatch[] = [];
  for (const q of quantitiesIn(postText)) {
    const sameValue = src.filter(
      (s) => s.family === q.family && Math.abs(s.value - q.value) < 1e-9,
    );
    if (sameValue.length === 0) continue;
    if (sameValue.some((s) => s.unit === q.unit)) continue;
    const key = `${q.value}|${q.unit}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ post: q.text, source: sameValue[0]!.text });
  }
  return out;
}
