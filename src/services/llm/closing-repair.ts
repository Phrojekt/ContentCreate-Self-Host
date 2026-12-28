// Reparo do fechamento (DEC-046). O modelo local, no prompt grande, esquece o
// fim do carrossel: termina num slide de contexto, reconta a notícia ou omite o
// CTA. Quando o verificador reprova o último slide, pedimos ao MESMO modelo só
// as peças do fechamento, numa tarefa curta, e o sistema monta o slide.
// Fail-safe: qualquer falha devolve o rascunho original.

import { logger } from "@/lib/logger";
import type { SlideContent } from "@/types";
import {
  CLOSING_EYEBROWS,
  checkClosing,
  finalizeClosing,
  type ClosingCheck,
} from "./closing";
import type { JsonCompleterLike } from "./language-repair";
import type { LlmOutput } from "./llm-provider";

type CtaKind = "salvar" | "enviar" | "comentar";

interface ClosingParts {
  cta: CtaKind;
  eyebrow: string;
  lead: string;
  consequencia: string;
  pergunta: string;
  chamada: string;
}

/** Slides de corpo (sem o fechamento, se houver) — o que o leitor já viu. */
function bodySlides(slides: SlideContent[]): SlideContent[] {
  return slides.at(-1)?.slideType === "closing" ? slides.slice(0, -1) : slides;
}

export function buildClosingPrompt(
  title: string,
  slides: SlideContent[],
  niche: string,
  feedback: string[] = [],
): string {
  const seen = bodySlides(slides)
    .map((s, i) => `${i + 1}. ${s.lead ?? ""} — ${s.body ?? ""}`)
    .join("\n")
    .slice(0, 1800);
  const fix = feedback.length
    ? `\nNA TENTATIVA ANTERIOR FALTOU:\n${feedback.map((f) => `- ${f}`).join("\n")}\n`
    : "";
  return `Você escreve o ÚLTIMO slide de um carrossel de Instagram sobre ${niche}, em português do Brasil.
O último slide NÃO resume a notícia: ele diz o que muda para quem lê, faz uma pergunta e pede UMA ação.

Título do post: ${title}
Slides que o leitor já viu:
${seen}
${fix}
Escreva estas peças:
- "cta": escolha UM — "salvar" (o post serve de consulta depois), "enviar" (há alguém óbvio que precisa ver) ou "comentar" (a pergunta divide opiniões).
- "eyebrow": UM destes rótulos: ${CLOSING_EYEBROWS.map((e) => `"${e}"`).join(", ")}.
- "lead": 3 a 8 palavras com a CONSEQUÊNCIA para quem lê. Não repita o título. Nada de "Conclusão", "Resumo", "E daí?", "O que fazer?".
- "consequencia": UMA frase (até 20 palavras) com o que muda na prática para quem trabalha com ${niche}. Sem números. Sem repetir fatos dos slides.
- "pergunta": UMA pergunta que cite o assunto específico desta notícia e ofereça duas opções concretas ligadas por "ou". Termina com "?". Proibido: "o que você acha", "adotaria no seu time", "conta nos comentários".
- "chamada": UMA frase que começa com o verbo da ação escolhida ("Salve…", "Manda…" ou "Responde…") e diz POR QUE, ligado a este assunto.

Exemplo do FORMATO (assunto fictício, NÃO copie as frases):
{"cta":"enviar","eyebrow":"PARA O SEU TIME","lead":"Seu plantão vai mudar de ritmo","consequencia":"Quem coordena equipes de saúde vai planejar a escala com dado em tempo real.","pergunta":"No seu hospital, o prontuário digital entra antes ou depois da troca da agenda?","chamada":"Manda para quem monta a escala do plantão no seu hospital."}

Responda SOMENTE com o objeto JSON.`;
}

function parseParts(text: string): ClosingParts | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const o = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const str = (k: string) =>
      typeof o[k] === "string" ? (o[k] as string).trim() : "";
    const cta = str("cta").toLowerCase();
    const parts: ClosingParts = {
      cta: (["salvar", "enviar", "comentar"].includes(cta)
        ? cta
        : "comentar") as CtaKind,
      eyebrow: str("eyebrow").toUpperCase(),
      lead: str("lead"),
      consequencia: str("consequencia"),
      pergunta: str("pergunta"),
      chamada: str("chamada"),
    };
    if (!parts.lead || !parts.consequencia || !parts.pergunta) return null;
    return parts;
  } catch {
    return null;
  }
}

function sentence(text: string, end: "." | "?"): string {
  let t = text.replace(/…/g, " ").replace(/\s+/g, " ").trim();
  // Pergunta: só a primeira (o modelo às vezes emenda "Ou você?").
  if (end === "?" && t.includes("?")) t = t.slice(0, t.indexOf("?"));
  t = t.replace(/[.!?]+$/, "").trim();
  return t ? `${t}${end}` : "";
}

/** Monta o slide de fechamento a partir das peças (a linha "Siga" vem depois). */
export function closingFromParts(parts: ClosingParts): SlideContent {
  const eyebrow = (CLOSING_EYEBROWS as readonly string[]).includes(
    parts.eyebrow,
  )
    ? parts.eyebrow
    : CLOSING_EYEBROWS[0];
  return {
    slideType: "closing",
    eyebrow,
    lead: parts.lead.replace(/[.!?]+$/, ""),
    body: [
      sentence(parts.consequencia, "."),
      sentence(parts.pergunta, "?"),
      parts.chamada ? sentence(parts.chamada, ".") : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** Põe o fechamento novo no lugar do antigo, ou no fim se o modelo não fez fechamento. */
function placeClosing(
  slides: SlideContent[],
  closing: SlideContent,
  maxSlides: number,
): SlideContent[] {
  if (slides.at(-1)?.slideType === "closing" || slides.length >= maxSlides) {
    return [...slides.slice(0, -1), closing];
  }
  return [...slides, closing];
}

export interface ClosingRepairResult {
  output: LlmOutput;
  repaired: boolean;
  check: ClosingCheck;
}

/**
 * Refaz o último slide quando ele não passa em `checkClosing` (ou nem é
 * fechamento). Até `tries` chamadas curtas; fica com a melhor. Nunca lança.
 */
export async function repairClosing(
  output: LlmOutput,
  completer: JsonCompleterLike,
  profile: { handle: string; niche: string },
  maxSlides: number,
  tries = 2,
): Promise<ClosingRepairResult> {
  const slides = output.slides ?? [];
  const title = output.shortTitle ?? "";
  const current = checkClosing(slides, title, profile.handle);
  const isClosing = slides.at(-1)?.slideType === "closing";
  if (slides.length === 0 || (isClosing && current.points === 15)) {
    return { output, repaired: false, check: current };
  }

  let best: { slides: SlideContent[]; check: ClosingCheck } | null = null;
  let feedback = isClosing ? current.violations : [];
  for (let i = 0; i < tries; i++) {
    let parts: ClosingParts | null = null;
    try {
      parts = parseParts(
        await completer.completeJson(
          buildClosingPrompt(title, slides, profile.niche, feedback),
        ),
      );
    } catch (err) {
      logger.warn({ err }, "Reparo do fechamento: chamada ao modelo falhou");
    }
    if (!parts) continue;
    const candidate = finalizeClosing(
      placeClosing(slides, closingFromParts(parts), maxSlides),
      profile,
    );
    const check = checkClosing(candidate, title, profile.handle);
    if (!best || check.points > best.check.points) {
      best = { slides: candidate, check };
    }
    if (check.points === 15 && check.violations.length === 0) break;
    feedback = check.violations;
  }

  // Só troca se melhorou (ou se antes nem havia fechamento).
  if (best && (!isClosing || best.check.points > current.points)) {
    return {
      output: { ...output, slides: best.slides },
      repaired: true,
      check: best.check,
    };
  }
  return { output, repaired: false, check: current };
}
