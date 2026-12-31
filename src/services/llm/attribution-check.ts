// Declaração sem lastro (R1). Caso real: o post dizia "conforme declarou o
// secretário da Previdência" e a matéria não citava secretário nenhum — e a
// nota era 100. Aqui conferimos se quem o post faz falar aparece na fonte, e
// tiramos o trecho que não se sustenta. Puro e testável.
import type { SlideContent } from "@/types";

import type { LlmOutput } from "./llm-provider";

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Quem costuma ser citado: como aparece no post (PT) e na fonte (PT ou EN). */
const ROLES: readonly [post: RegExp, source: RegExp][] = (
  [
    ["secretari[oa]s?", "secretary"],
    ["ministr[oa]s?", "minister|secretary"],
    ["presidentes?", "president|chair(?:man|woman)?"],
    ["diretor(?:a|es|as)?", "director|head|chief|executive"],
    ["governador(?:a|es|as)?", "governor"],
    ["prefeit[oa]s?", "mayor"],
    ["senador(?:a|es|as)?", "senator"],
    ["deputad[oa]s?", "representative|lawmaker|congress(?:man|woman)"],
    ["porta[- ]voz(?:es)?", "spokes\\w+"],
    ["ceo", "ceo|chief executive"],
    ["fundador(?:a|es|as)?", "founder|co-founder"],
    ["economistas?", "economist"],
    ["analistas?", "analyst"],
    ["especialistas?", "expert|specialist"],
    ["pesquisador(?:a|es|as)?", "researcher|scientist"],
    ["professor(?:a|es|as)?", "professor|teacher"],
    ["advogad[oa]s?", "lawyer|attorney"],
    ["consultor(?:a|es|as)?", "consultant|adviser|advisor"],
    ["gerentes?", "manager"],
    ["autoridades?", "authorit\\w+|official"],
  ] as const
).map(([pt, en]) => [
  new RegExp(`\\b(?:${pt})\\b`),
  new RegExp(`\\b(?:${pt}|(?:${en})s?)\\b`),
]);

/** Marcas de que alguém está sendo citado, no post (texto sem acento). */
const REPORTING =
  /\b(?:declar(?:ou|a|am|aram)|afirm(?:ou|a|am|aram)|disse(?:ram)?|diz(?:em)?|explic(?:ou|a|am|aram)|destac(?:ou|a|am|aram)|ressalt(?:ou|a|am|aram)|alert(?:ou|a|am|aram)|avali(?:ou|a|am|aram)|defend(?:eu|e|em|eram)|coment(?:ou|a|am|aram)|inform(?:ou|a|am|aram)|apont(?:ou|a|am|aram)|admit(?:iu|e|em|iram)|garant(?:iu|e|em|iram)|segundo|conforme|de acordo com|nas palavras de)\b/;

/** A fonte tem alguém falando? Sem isso não existe slide de citação. */
const SOURCE_SPEECH =
  /["“”«»]|\b(?:said|says|told|stated|wrote|according to|disse|diz|afirm\w+|declar\w+|segundo|conforme|de acordo com|explic\w+|destac\w+|ressalt\w+|avali\w+|coment\w+|inform\w+)\b/;

const NOT_A_NAME = new Set(
  "a o as os da de do das dos e the of governo ministerio banco instituto empresa agencia federal nacional".split(
    " ",
  ),
);

/** Papéis citados em `text` que a fonte não menciona. */
function missingRoles(text: string, source: string): string[] {
  return ROLES.flatMap(([post, inSource]) => {
    const found = post.exec(text);
    return found && !inSource.test(source) ? [found[0]] : [];
  });
}

/** Nome de pessoa logo após "segundo/disse/afirmou…" que a fonte não tem. */
function missingName(sentence: string, source: string): string[] {
  const m =
    /(?:[Ss]egundo|[Cc]onforme|[Dd]e acordo com|[Dd]eclarou|[Aa]firmou|[Dd]isse|[Ee]xplicou)\s+(?:o |a )?((?:\p{Lu}\p{Ll}+\s+){1,3}\p{Lu}\p{Ll}+)/u.exec(
      sentence,
    );
  if (!m) return [];
  const words = norm(m[1]!)
    .split(/\s+/)
    .filter((w) => !NOT_A_NAME.has(w));
  if (words.length < 2 || words.some((w) => source.includes(w))) return [];
  return [m[1]!];
}

/** Quem a frase faz falar sem a fonte sustentar (vazio = frase ok). */
function unsupportedIn(sentence: string, source: string): string[] {
  const text = norm(sentence);
  if (!REPORTING.test(text)) return [];
  return [...missingRoles(text, source), ...missingName(sentence, source)];
}

/** Problema do slide de citação (autor inventado, ou fonte sem fala). */
function unsupportedQuote(slide: SlideContent, source: string): string[] {
  // Sem o bloco de citação o slide é texto corrido: o corpo já é conferido.
  if (!slide.quote?.text?.trim()) return [];
  if (!SOURCE_SPEECH.test(source)) return ["a matéria não cita ninguém"];
  const author = slide.quote.author.trim();
  const who = norm(`${author} ${slide.quote.role}`);
  const roles = missingRoles(who, source);
  if (roles.length > 0) return roles;
  const names = norm(author)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !NOT_A_NAME.has(w))
    .filter((w) => !ROLES.some(([post]) => post.test(w)));
  return names.length > 0 && !names.some((w) => source.includes(w))
    ? [author]
    : [];
}

const sentences = (text: string) => text.split(/(?<=[.!?])(\s+)/);

/** Onde o post atribui fala a quem a fonte não cita ("slide 3: secretário"). */
export function unsupportedAttributions(
  output: LlmOutput,
  sourceText: string,
): string[] {
  const source = norm(sourceText);
  const found: [string, string[]][] = [
    [
      "legenda",
      sentences(output.caption ?? "").flatMap((s) => unsupportedIn(s, source)),
    ],
    ...(output.slides ?? []).map((slide, i): [string, string[]] => [
      `slide ${i + 1}`,
      [
        ...unsupportedQuote(slide, source),
        ...sentences(slide.body ?? "").flatMap((s) => unsupportedIn(s, source)),
      ],
    ]),
  ];
  return found
    .filter(([, who]) => who.length > 0)
    .map(([where, who]) => `${where}: ${[...new Set(who)].join(", ")}`);
}

/**
 * Tira do post o que não se sustenta: a frase com a atribuição e o slide de
 * citação inventada. O fechamento nunca sai, só a frase.
 */
export function stripUnsupportedAttributions(
  output: LlmOutput,
  sourceText: string,
): LlmOutput {
  const source = norm(sourceText);
  const clean = (text: string) => {
    const parts = sentences(text);
    let out = "";
    for (let i = 0; i < parts.length; i += 2) {
      if (unsupportedIn(parts[i]!, source).length === 0) {
        out += parts[i]! + (parts[i + 1] ?? "");
      }
    }
    return out.trim();
  };
  const slides = (output.slides ?? []).flatMap((slide) => {
    if (slide.slideType !== "closing" && unsupportedQuote(slide, source).length)
      return [];
    const body = clean(slide.body ?? "");
    return body ? [{ ...slide, body }] : [];
  });
  return { ...output, caption: clean(output.caption ?? ""), slides };
}
