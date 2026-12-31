// Buscas no banco de imagens (DEC-043): o LLM local traduz o ASSUNTO da notícia
// em cenas FOTOGRAFÁVEIS, em inglês ("server room technician", "semiconductor
// wafer closeup"), sem marcas nem nomes — banco de imagem devolve logo e
// produto quando a busca leva marca. Fail-safe: erro → buscas genéricas do nicho.

import { projectConfig } from "@config/project.config";
import { logger } from "@/lib/logger";
import type { NewsItem } from "@/types";

export type StockQueryWriter = (
  item: NewsItem,
  count: number,
) => Promise<string[]>;

export function buildStockQueryPrompt(item: NewsItem, count: number): string {
  return `You pick photos from a free stock photo bank (like Pexels) to illustrate a news story in a sober, journalistic way, as a newspaper would.
Write ${count} different search queries, one per line, no numbering, no quotes.

HOW TO THINK: what PHYSICAL object, place or activity is at the center of this story? Search for that.
Examples of the reasoning (do not copy them): a story about a new graphics card → "graphics card closeup"; about a social network changing its feed → "person scrolling phone"; about a browser blocking scam sites → "laptop browser warning"; about chip exports → "semiconductor wafer".

RULES:
- Each query: 2 to 4 English words describing something a photographer could shoot.
- No company, product, brand or people names.
- Never diagrams, charts, art, illustrations, renders or concepts; no words like "innovation", "future", "AI", "generated".
- The first query is the most specific to the story; the last one can be broader.

NEWS TITLE: ${item.title}
SUMMARY: ${item.summary.slice(0, 500)}`;
}

/** Marcas que o banco devolveria como logo/produto (e nomes do próprio título). */
const BRAND =
  /\b(nvidia|openai|chatgpt|gpt|google|gemini|apple|iphone|microsoft|copilot|meta|facebook|instagram|whatsapp|amazon|aws|tesla|samsung|anthropic|claude|deepseek|huawei|intel|amd|xiaomi|ibm|oracle|x|twitter)\b/i;
const ABSTRACT =
  /\b(innovation|future|futuristic|concept|ai|artificial|abstract|idea|diagram|chart|graph|art|artwork|generated|illustration|render|3d|icon|logo)\b/i;

/** Nomes próprios do título (palavras capitalizadas fora do início). */
function properNouns(title: string): Set<string> {
  const words = title.split(/\s+/).slice(1);
  const out = new Set<string>();
  for (const w of words) {
    const clean = w.replace(/[^\p{L}\d]/gu, "");
    if (clean.length >= 3 && /^\p{Lu}/u.test(clean)) {
      out.add(clean.toLowerCase());
    }
  }
  return out;
}

export function sanitizeQuery(raw: string, title = ""): string | null {
  const q = raw
    .replace(/^[\s\-*\d.)]+/, "")
    .replace(/["'`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = q.split(" ").filter(Boolean);
  if (words.length < 1 || words.length > 5) return null;
  if (BRAND.test(q) || ABSTRACT.test(q)) return null;
  const names = properNouns(title);
  if (words.some((w) => names.has(w))) return null;
  return q;
}

export function parseStockQueries(
  text: string,
  count: number,
  title = "",
): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const q = sanitizeQuery(line, title);
    if (q && !out.includes(q)) out.push(q);
    if (out.length >= count) break;
  }
  return out;
}

/**
 * Casa só a partir do início de uma palavra: "cargo" não é "car". `whole` são
 * palavras curtas, que valem inteiras (com plural): "app", "lei", "carro".
 */
function topic(whole: string, stems = ""): RegExp {
  const exact = `(?:${whole})s?(?!\\p{L})`;
  return new RegExp(`(?<!\\p{L})(?:${exact}${stems ? `|${stems}` : ""})`, "iu");
}

/** Buscas de reserva por palavra-chave do título (PT/EN). */
const FALLBACK_TOPICS: readonly [RegExp, string][] = [
  [
    topic("chip|gpu", "semicondut|semiconductor|processador"),
    "computer chip closeup",
  ],
  [topic("data ?center|server|servidor|servidores|nuvem|cloud"), "server room"],
  [
    topic("app|celular|celulares|smartphone", "aplicativo"),
    "person using smartphone",
  ],
  [topic("robot|robotics", "robô|robótic"), "industrial robot arm"],
  [topic("carro|car|veículo|vehicle"), "car dashboard technology"],
  [topic("health|hospital|hospitais", "saúde|médic"), "doctor using tablet"],
  [
    topic("school|student", "educa|escola|universidade"),
    "students using laptops",
  ],
  [
    topic("security|hacker|ataque|segurança", "cyber|ciber"),
    "cybersecurity monitoring screens",
  ],
  [
    topic("lei|law|government|senado|congress|congresso", "regula|governo"),
    "government building",
  ],
  [
    topic("company|companies|market|stock|ações", "empresa|mercado|invest"),
    "business meeting office",
  ],
  [topic("dado|data|analytics"), "data analyst monitors"],
  [topic("game|jogo|gaming"), "gamer playing video game"],
];
export function fallbackQueries(
  item: NewsItem,
  count: number,
  /** Buscas de reserva da marca (DEC-048). */
  reserve: readonly string[] = projectConfig.imagery.fallbackQueries,
): string[] {
  const text = `${item.title} ${item.summary}`;
  const out: string[] = [];
  for (const [re, q] of FALLBACK_TOPICS) {
    if (re.test(text) && !out.includes(q)) out.push(q);
  }
  for (const q of reserve) if (!out.includes(q)) out.push(q);
  return out.slice(0, Math.max(count, 2));
}

export function ollamaStockQueryWriter(options: {
  model: string;
  reserve?: readonly string[];
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): StockQueryWriter {
  const base = (options.baseUrl ?? "http://localhost:11434").replace(/\/$/, "");
  const fetchFn = options.fetchFn ?? fetch;
  return async (item, count) => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? 60_000,
    );
    try {
      const res = await fetchFn(`${base}/api/generate`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: options.model,
          prompt: buildStockQueryPrompt(item, count + 1),
          stream: false,
          options: { temperature: 0.4 },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { response?: string };
      const queries = parseStockQueries(
        body.response ?? "",
        count + 1,
        item.title,
      );
      if (queries.length === 0) throw new Error("nenhuma busca utilizável");
      // Reserva no fim: se as buscas do LLM não acharem nada, o genérico acha.
      return [...queries, ...fallbackQueries(item, 1, options.reserve)];
    } catch (err) {
      logger.debug(
        { err: err instanceof Error ? err.message : String(err) },
        "Busca de imagem: LLM indisponível — usando buscas genéricas",
      );
      return fallbackQueries(item, count + 1, options.reserve);
    } finally {
      clearTimeout(timer);
    }
  };
}
