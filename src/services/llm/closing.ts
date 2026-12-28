// Fechamento do carrossel (DEC-046). O último slide é o que faz o leitor AGIR,
// não um resumo: (1) E DAÍ — uma frase com a consequência para quem lê;
// (2) uma pergunta DESTA notícia, com duas saídas concretas; (3) UM CTA
// primário com motivo (salvar / enviar / comentar). A linha "Siga @…" é texto
// fixo da marca — o sistema acrescenta, o modelo não precisa lembrar.
// Puro: recebe dados, devolve dados.

import { contentWords, coverage, isEcho } from "@/services/rendering/text-echo";
import type { SlideContent } from "@/types";

/** Rótulos do fechamento — nunca "RESUMO", que convida a recontar a notícia. */
export const CLOSING_EYEBROWS = [
  "E AGORA?",
  "PARA O SEU TIME",
  "SUA VEZ",
  "GUARDE ISTO",
] as const;

/** Texto do slide final sem a linha "Siga": de 15 a 50 palavras. */
export const CLOSING_MIN_WORDS = 15;
export const CLOSING_MAX_WORDS = 50;

/** Linha fixa da marca no fim do último slide. */
export function followLine(handle: string, niche: string): string {
  return `Siga ${handle} para não perder o que vale a sua atenção em ${niche}.`;
}

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9@ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const GENERIC_EYEBROWS = new Set([
  "resumo",
  "em resumo",
  "conclusao",
  "para concluir",
  "fechamento",
  "final",
]);

/** Ganchos de etiqueta: cabem em qualquer post e não dizem nada. */
const GENERIC_LEADS = new Set([
  "conclusao",
  "resumo",
  "em resumo",
  "resumindo",
  "para concluir",
  "e dai",
  "a pergunta que fica",
  "consideracoes finais",
  "acao imediata",
  "o que fica",
  "o que vem por ai",
  "e agora",
  "o que fazer",
  "na pratica",
]);

/** Perguntas prontas (as do prompt antigo e as genéricas) que o modelo copiava. */
const CANNED_QUESTIONS = [
  "voce adotaria isso no seu time agora ou esperaria mais evidencias",
  "voce adotaria essa nova tecnologia no seu time agora ou esperaria mais evidencias",
  "isso muda a arquitetura que voces usam hoje",
  "qual risco voce ainda nao mapeou aqui",
  "o que voce acha",
  "o que isso significa para voce",
  "o que voces acham",
  "conta nos comentarios",
  "e voce o que acha",
  // O formato do prompt copiado ao pé da letra.
  "x ou y",
];

/** Verbo de CTA primário: salvar, enviar/marcar alguém ou comentar/responder. */
const PRIMARY_CTA =
  /\b(salv[ea]|guard[ea]|mand[ea]|envi[ea]|compartilh[ea]|marqu?e|marca|coment[ea]|respond[ea]|conta pra gente|deixe nos comentarios|deixa nos comentarios)\b/;

function sentences(text: string): string[] {
  // Ponto só fecha frase seguido de espaço/fim: "@ia.e.dados" e "1.5" ficam inteiros.
  return (text.match(/[^\s].*?(?:[.!?]+(?=\s|$)|$)/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
}

function isFollowSentence(sentence: string, handle: string): boolean {
  const n = norm(sentence);
  const h = norm(handle).replace(/^@/, "");
  return (
    /^siga\b/.test(n) || (h.length > 0 && n.includes(h) && /\bsiga\b/.test(n))
  );
}

/** Corpo do fechamento sem a linha "Siga" (é o que o leitor de fato lê como conteúdo). */
export function closingContent(body: string, handle: string): string {
  return sentences(body)
    .filter((s) => !isFollowSentence(s, handle))
    .join(" ");
}

/**
 * Acerto determinístico do último slide, ANTES do verificador: marca como
 * fechamento, troca o rótulo "RESUMO" e garante a linha "Siga" exata (tira
 * variações como "Siga @x para mais insights"). Não inventa pergunta nem CTA —
 * isso o verificador cobra e devolve ao modelo como feedback.
 */
export function finalizeClosing(
  slides: SlideContent[],
  profile: { handle: string; niche: string },
): SlideContent[] {
  const last = slides.at(-1);
  if (!last || slides.length < 2) return slides;
  if (last.slideType && last.slideType !== "closing") return slides;

  const eyebrow = last.eyebrow?.trim() ?? "";
  const content = closingContent(last.body ?? "", profile.handle);
  const fixed: SlideContent = {
    ...last,
    slideType: "closing",
    eyebrow:
      !eyebrow || GENERIC_EYEBROWS.has(norm(eyebrow))
        ? CLOSING_EYEBROWS[0]
        : eyebrow,
    body: [content, followLine(profile.handle, profile.niche)]
      .filter(Boolean)
      .join(" "),
  };
  return [...slides.slice(0, -1), fixed];
}

export interface ClosingCheck {
  /** Pontos de 0 a 15 (pergunta 5 + CTA primário 5 + não é resumo 5). */
  points: number;
  violations: string[];
}

/**
 * Avalia o último slide pelo que ele PROVOCA: pergunta própria desta notícia,
 * um CTA primário e nada de recontar os slides anteriores. Mensagens começam
 * com "Último slide:" (a Revisão agrupa por esse prefixo).
 */
export function checkClosing(
  slides: SlideContent[],
  title: string,
  handle: string,
): ClosingCheck {
  const last = slides.at(-1);
  if (!last) return { points: 0, violations: [] };
  const violations: string[] = [];
  let points = 0;

  const content = closingContent(last.body ?? "", handle);
  const parts = sentences(content);
  const questions = parts.filter((s) => s.endsWith("?"));
  const ctas = parts.filter(
    (s) => !s.endsWith("?") && PRIMARY_CTA.test(norm(s)),
  );
  const statements = parts.filter(
    (s) => !s.endsWith("?") && !PRIMARY_CTA.test(norm(s)),
  );

  // (2) Pergunta desta notícia — não as prontas.
  const canned = questions.find((q) =>
    CANNED_QUESTIONS.some((c) => norm(q).includes(c)),
  );
  if (questions.length === 0) {
    violations.push(
      "Último slide: pergunta de engajamento ausente — pergunte algo DESTA notícia, com duas saídas concretas (uma ou outra)",
    );
  } else if (canned) {
    violations.push(
      `Último slide: pergunta pronta ("${canned}") — escreva uma pergunta que cite o assunto desta notícia`,
    );
  } else {
    points += 5;
  }

  // (3) UM CTA primário com verbo de ação (pergunta de comentário também vale
  // quando pede a resposta: "responde aí").
  const askedToComment = questions.some((q) => PRIMARY_CTA.test(norm(q)));
  if (ctas.length > 0 || askedToComment) {
    points += 5;
  } else {
    violations.push(
      "Último slide: falta o CTA primário — UMA chamada com motivo: salvar, mandar para alguém ou comentar",
    );
  }

  // (1) Consequência, não resumo: no máximo UMA frase de afirmação, sem
  // números e sem recontar os slides anteriores.
  const earlier = slides
    .slice(0, -1)
    .map((s) => [s.lead, s.body].filter(Boolean).join(" "))
    .join(" ");
  const statement = statements.join(" ");
  const recap =
    statements.length > 1 ||
    /\d/.test(statement) ||
    (contentWords(statement).length >= 6 &&
      coverage(statement, earlier) >= 0.7);
  if (statements.length === 0) {
    violations.push(
      'Último slide: falta o "e daí" — uma frase com a consequência para quem lê',
    );
  } else if (recap) {
    violations.push(
      'Último slide: resume a notícia em vez de apontar a consequência — UMA frase de "e daí" para quem lê, sem números nem fatos repetidos',
    );
  } else {
    points += 5;
  }

  const lead = last.lead?.trim() ?? "";
  if (lead && (GENERIC_LEADS.has(norm(lead)) || isEcho(lead, title))) {
    violations.push(
      `Último slide: gancho "${lead}" é etiqueta ou repete o título — diga a consequência para quem lê`,
    );
  }

  return { points, violations };
}
