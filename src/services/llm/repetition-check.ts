// Repetição entre slides (DEC-033). O modelo enchia o carrossel repetindo o
// mesmo fato com outras palavras ("adiou seis semanas… de novembro para
// janeiro" em três slides), gerando várias páginas iguais. Medimos fatos
// repetidos pelos PARES de palavras de conteúdo compartilhados entre dois
// slides (calibrado nos rascunhos reais: sobreposição normal de tema fica em
// 2–4 pares; repetição de verdade passa de 5 ou de 30% do slide menor).
// Puro e testável.

import type { SlideContent } from "@/types";

const STOP = new Set(
  (
    "a o os as de da do das dos e em no na nos nas um uma uns umas para por com sem que se ao aos " +
    "a as e sao foi ser esta estao como mais menos mas ou sua seu suas seus isso esta este essa " +
    "esse pela pelo pelas pelos ja nao sim tambem entre sobre apos ate quando onde qual quais " +
    "muito muita muitos muitas pode podem deve devem ter tem sendo seja ainda agora " +
    "the and of to in for on with is are"
  ).split(" "),
);

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Pares de palavras de conteúdo adjacentes (sem palavras vazias). */
export function contentBigrams(text: string): Set<string> {
  const ws = norm(text)
    .split(/[^a-z0-9%]+/)
    .filter((w) => w && !STOP.has(w) && (w.length >= 3 || /\d/.test(w)));
  const out = new Set<string>();
  for (let i = 0; i + 1 < ws.length; i++) out.add(`${ws[i]} ${ws[i + 1]}`);
  return out;
}

export interface RepeatedPair {
  /** Índices em `slides` (0-based). */
  a: number;
  b: number;
  /** Alguns dos trechos repetidos (para a mensagem). */
  shared: string[];
}

const slideText = (s: SlideContent) =>
  [s.lead, s.body, s.stat?.label, s.quote?.text].filter(Boolean).join(". ");

/**
 * Pares de slides de CORPO que repetem informação. O fechamento fica de fora
 * (é síntese — sobrepõe por natureza) e os pares que repetem o título também
 * (o assunto do post aparece em todo slide). Repetição = 5+ pares
 * compartilhados, ou 30%+ do slide menor, ou 3+ incluindo um número/data.
 */
export function repeatedSlidePairs(
  slides: SlideContent[],
  title = "",
): RepeatedPair[] {
  const titleGrams = contentBigrams(title);
  const lastIsClosing =
    slides.at(-1)?.slideType === "closing" || slides.length > 2;
  const body = (lastIsClosing ? slides.slice(0, -1) : slides).map(
    (s) =>
      new Set(
        [...contentBigrams(slideText(s))].filter((g) => !titleGrams.has(g)),
      ),
  );
  const pairs: RepeatedPair[] = [];
  for (let i = 0; i < body.length; i++) {
    for (let j = i + 1; j < body.length; j++) {
      const shared = [...body[i]!].filter((g) => body[j]!.has(g));
      const ratio =
        shared.length / Math.max(1, Math.min(body[i]!.size, body[j]!.size));
      const numeric = shared.some((g) => /\d/.test(g));
      if (
        shared.length >= 5 ||
        ratio >= 0.3 ||
        (numeric && shared.length >= 3)
      ) {
        pairs.push({ a: i, b: j, shared: shared.slice(0, 3) });
      }
    }
  }
  return pairs;
}

const RICH = new Set(["stat", "comparison", "quote"]);

/**
 * Remove slides repetidos (determinístico): para cada par, sai o slide de
 * menor valor — o de contexto quando o outro é número/comparação/citação,
 * senão o que vem depois. Nunca tira o fechamento e nunca deixa menos que
 * `minSlides`. Devolve os slides restantes e quantos saíram.
 */
export function dropRepeatedSlides(
  slides: SlideContent[],
  minSlides: number,
  title = "",
): { slides: SlideContent[]; dropped: number } {
  let current = [...slides];
  let dropped = 0;
  for (;;) {
    if (current.length <= minSlides) break;
    const [pair] = repeatedSlidePairs(current, title);
    if (!pair) break;
    const a = current[pair.a]!;
    const b = current[pair.b]!;
    const victim =
      RICH.has(b.slideType ?? "") && !RICH.has(a.slideType ?? "")
        ? pair.a
        : pair.b;
    current = current.filter((_, i) => i !== victim);
    dropped++;
  }
  return { slides: current, dropped };
}
