// Guarda de ENQUADRAMENTO (R9 — comunicologia, DEC-036/038). Duas regras que o
// prompt pede e o modelo esquece, agora verificadas por código:
//   1. Carga leve: no máximo `MAX_NUMBERS_PER_SLIDE` números por slide de
//      contexto (slides de estatística/comparação existem para carregar número).
//   2. Sem urgência falsa nem apelo ao medo: o vocabulário de alarme só passa
//      se a própria matéria o usa (aí é fato, não enquadramento).
// Puro e testável.

import type { SlideContent } from "@/types";

export const MAX_NUMBERS_PER_SLIDE = 2;

/** Slides que carregam número por definição não entram na contagem. */
const NUMBER_FRIENDLY = new Set(["stat", "comparison", "cover", "closing"]);

// Número "solto": dígitos colados em letras (fato1x, GPT4o) não contam.
const NUMBER_RE = /(?<![\p{L}\d])\d+(?:[.,]\d+)*(?![\p{L}\d])/gu;
const YEAR_ONLY = /^(?:19|20)\d{2}$/;

/** Números distintos do texto (anos e ordinais de lista não contam). */
export function distinctNumbers(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(NUMBER_RE)) {
    const n = m[0];
    if (YEAR_ONLY.test(n)) continue;
    out.add(n.replace(/[.,]$/, ""));
  }
  return [...out];
}

export interface HeavySlide {
  /** Índice 0-based do slide. */
  index: number;
  numbers: string[];
}

/** Slides de contexto com mais números do que o leitor aguenta. */
export function heavySlides(slides: SlideContent[]): HeavySlide[] {
  const out: HeavySlide[] = [];
  slides.forEach((s, index) => {
    if (s.slideType && NUMBER_FRIENDLY.has(s.slideType)) return;
    const numbers = distinctNumbers(`${s.lead} ${s.body}`);
    if (numbers.length > MAX_NUMBERS_PER_SLIDE) out.push({ index, numbers });
  });
  return out;
}

/** Vocabulário de urgência falsa e apelo ao medo (raízes, sem acento). */
const ALARM_TERMS: readonly string[] = [
  "urgente",
  "urgencia",
  "corra",
  "ultima chance",
  "nao perca",
  "so hoje",
  "agora ou nunca",
  "antes que seja tarde",
  "nao deixe passar",
  "apocalipse",
  "apocaliptic",
  "catastrofe",
  "catastrofic",
  "panico",
  "alarmante",
  "assustador",
  "aterrorizante",
  "desespero",
  "vai te substituir",
  "vai substituir voce",
  "ameaca real",
  "voce esta em perigo",
  "ninguem esta a salvo",
  "bomba",
];

function plain(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Termos de alarme usados no post que a matéria NÃO usa. Sem texto-fonte,
 * qualquer ocorrência conta.
 */
export function unsupportedAlarmTerms(
  postText: string,
  sourceText?: string,
): string[] {
  const post = plain(postText);
  const source = sourceText ? plain(sourceText) : "";
  return ALARM_TERMS.filter((t) => {
    const re = new RegExp(`(?<![a-z])${t}`);
    return re.test(post) && !re.test(source);
  });
}
