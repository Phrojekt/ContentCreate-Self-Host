// Prompts das imagens GERADAS (DEC-042). Regras de segurança jurídica e editorial
// embutidas em TODO prompt: ilustração conceitual (nunca "foto" de um fato),
// sem pessoas reais, sem rostos, sem logos/marcas, sem texto, sem imitar
// artista vivo. O conceito vem de um LLM local que descreve só o ASSUNTO.

import type { NewsItem } from "@/types";

/** Estilo único e coeso — a identidade visual vem daqui, não da notícia. */
export const GENERATED_STYLE =
  "flat editorial illustration, modern vector style, bold geometric shapes, " +
  "soft gradients, dark navy background with warm accent colors, clean " +
  "composition with generous negative space";

/**
 * Sufixo SÓ POSITIVO: o FLUX não tem prompt negativo e cita o que "não" deve
 * ter, o que faz aparecer (bandeiras, texto). Os vetos ficam no escritor de
 * conceitos, no filtro `conceptIsSafe` e na inspeção visual.
 */
export const GENERATED_SAFETY =
  "purely abstract symbolic imagery built only from simple geometric shapes, " +
  "circuit lines, gears, chips, nodes, waves, cubes and soft glowing light";

export type ImageRole = "cover" | "support";

/** Ângulos distintos para a galeria não repetir a mesma imagem. */
const SUPPORT_ANGLES = [
  "close-up detail of the central idea, abstract and minimal",
  "wide abstract pattern that evokes the theme, subtle and calm",
  "symbolic object on a plain background that represents the idea",
];

/** Monta o prompt final a partir de um conceito (frase em inglês, só o assunto). */
export function composeImagePrompt(
  concept: string,
  role: ImageRole,
  index = 0,
): string {
  const angle =
    role === "support"
      ? `${SUPPORT_ANGLES[index % SUPPORT_ANGLES.length]}, `
      : "hero composition, ";
  return `${concept.trim().replace(/[.\s]+$/, "")}. ${angle}${GENERATED_STYLE}. ${GENERATED_SAFETY}.`;
}

/** Conceito de reserva quando o LLM está fora: um tema genérico do nicho. */
export function fallbackConcept(item: NewsItem): string {
  void item;
  return "abstract visual metaphor for artificial intelligence and data, glowing network nodes and flowing lines";
}

/** Pede ao LLM UM conceito visual por linha (inglês, sem nomes próprios). */
export function buildConceptPrompt(item: NewsItem, count: number): string {
  return `You write briefs for an illustrator who makes abstract editorial illustrations for social media.
Read the news below and write ${count} different visual concepts (one per line, no numbering, no quotes), each ONE short sentence in English describing a symbolic scene or object that conveys the TOPIC.

STRICT RULES:
- Describe the idea, never the event literally; no real people, no famous names, no company or product names, no logos.
- No text, letters, numbers, signs, labels, banners, posters, books with titles or screens showing writing.
- No flags, no national or cultural landmarks or stereotypes (do not depict countries, cities or ethnic symbols); use universal symbols instead (chips, circuits, locks, gears, graphs, shapes).
- Never mention flags, maps, globes, countries, doors, question marks, documents or screens.
- Concrete visual objects and shapes only (e.g. "a glowing chip floating above a stack of translucent books").

NEWS TITLE: ${item.title}
SUMMARY: ${item.summary.slice(0, 500)}`;
}

/** Termos que, vindos do LLM, trariam texto, bandeiras, logos ou pessoas à imagem. */
const UNSAFE_CONCEPT =
  /\b(flags?|banners?|posters?|signs?|signage|labels?|text|letters?|words?|numbers?|digits?|logos?|brands?|screens?|books?|documents?|papers?|newspapers?|faces?|people|person|man|woman|men|women|hands?|crowd|portrait|china|chinese|russia|usa|america|united states|europe|brazil|map|globe|question mark|door)\b/i;

export function conceptIsSafe(concept: string): boolean {
  return !UNSAFE_CONCEPT.test(concept);
}

/** Lê as linhas do LLM; descarta vazias, longas demais e com cara de nome próprio de marca. */
export function parseConcepts(text: string, count: number): string[] {
  return text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^[\s\-*\d.)]+/, "")
        .replace(/^["']|["']$/g, "")
        .trim(),
    )
    .filter((l) => l.length >= 15 && l.length <= 260 && conceptIsSafe(l))
    .slice(0, count);
}
