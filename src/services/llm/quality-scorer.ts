import { QUALITY_MIN_SCORE } from "@/constants/quality";
import {
  checkClosing,
  closingContent,
  CLOSING_MAX_WORDS,
  CLOSING_MIN_WORDS,
} from "./closing";
import { clarityIssues } from "./clarity-check";
import { englishLeak, type LeakKind } from "./language-check";
import { copyOverlapRatio } from "./originality-check";
import { unsupportedYears, type YearContext } from "./year-check";
import { unsupportedAttributions } from "./attribution-check";
import { quantityMismatches } from "./fact-check";
import { repeatedSlidePairs } from "./repetition-check";
import {
  heavySlides,
  MAX_NUMBERS_PER_SLIDE,
  unsupportedAlarmTerms,
} from "./framing-check";
import type { ContentTarget } from "./content-target";
import type { LlmOutput } from "./llm-provider";
import type { SlideContent } from "@/types";

/** Lead é gancho curto (prompt: 3–8 palavras). */
export const LEAD_MAX_WORDS = 8;
export const LEAD_MAX_CHARS = 70;

/** O que há de errado com um lead (gancho), ou `null` se está no padrão. */
export function leadProblem(lead: string): "long" | "short" | null {
  const text = lead.trim();
  if (!text) return null; // lead vazio é outra regra
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words > LEAD_MAX_WORDS || text.length > LEAD_MAX_CHARS) return "long";
  return words < 2 ? "short" : null;
}

export interface ScoreBreakdown {
  slideCount: number; // 15 pts
  leadQuality: number; // 20 pts
  bodyLength: number; // 20 pts
  lastSlide: number; // 20 pts ("Siga" 5 + pergunta 5 + CTA primário 5 + sem resumo 5)
  caption: number; // 10 pts (5 fonte + 5 min chars)
  hashtags: number; // 5 pts
  shortTitle: number; // 5 pts (não vazio e ≤ 12 palavras)
  language: number; // 20 pts (R0 — vazamento de inglês)
  originality: number; // 15 pts (R2 — cópia literal da fonte)
  archetypeVariety: number; // 10 pts (brand guide sec 8 — arquétipos variados)
  /**
   * 10 pts (R6 — clareza didática). PENALIDADE: entra no total como
   * `clarity − 10`, então texto claro não "ganha" pontos extras; texto com
   * frases telegráficas/soltas/de efeito perde até 10.
   */
  clarity: number;
  /**
   * 10 pts (R1 — anos sem lastro, DEC-032). PENALIDADE como `clarity`: entra no
   * total como `yearGuard − 10`; um ano que não está na matéria derruba a nota
   * abaixo do piso (teto 85) para o loop regenerar com o feedback.
   */
  yearGuard: number;
  /**
   * 10 pts (DEC-033) — PENALIDADE: slides que repetem a mesma informação
   * (−5 por par, teto 85 se houver qualquer um).
   */
  repetition: number;
  /**
   * 10 pts (R1, DEC-033) — PENALIDADE: número da matéria com a unidade trocada
   * ("seis semanas" → "6 meses"). Teto 70: é erro de fato.
   */
  factGuard: number;
  /**
   * 10 pts (R9, DEC-038) — PENALIDADE: slide de contexto com mais de 2 números
   * ou vocabulário de urgência/medo que a matéria não usa. Teto 85.
   */
  framing: number;
}

export interface ScoreResult {
  total: number;
  passed: boolean;
  breakdown: ScoreBreakdown;
  /** Descrição legível de cada critério violado — para log e debug. */
  violations: string[];
}

/**
 * Leads proibidos: nomes de slots (antigos e novos formatos) e genéricos vazios.
 * Comparação case-insensitive sem pontuação.
 */
const BANNED_LEADS = new Set([
  // Nomes de slots antigos (formato SLOT N: NOME)
  "fato central",
  "causa e contexto",
  "impacto prático",
  "impacto pratico",
  "debate e cta",
  "dado de suporte",
  "aprofundamento",
  // Frases do novo formato de header (verbo + complemento)
  "apresente o fato central",
  "explique por que aconteceu",
  "mostre o impacto prático",
  "mostre o impacto pratico",
  "encerre com debate e cta",
  "ancore com um dado de suporte",
  "aprofunde com ângulos diferentes",
  "aprofunde com angulos diferentes",
  // Genéricos de uma palavra que não informam nada
  "inovação",
  "inovacao",
  "tecnologia",
  "resumo",
  "conclusão",
  "conclusao",
  "informação",
  "informacao",
  "destaque",
  "atenção",
  "atencao",
  "importante",
  "contexto",
  "introdução",
  "introducao",
  "intro",
  "novidade",
  "notícia",
  "noticia",
  "saiba mais",
]);

function normalizeForBanCheck(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,!?:;]/g, "")
    .trim();
}

/**
 * Unidades de texto "de voz humana" gerado, avaliadas SEPARADAMENTE (não como
 * um único blob) pelos gates de idioma e originalidade — um único slide
 * vazando inglês ou copiado da fonte não pode se diluir na média de um
 * carrossel de 4-9 slides e escapar do gate.
 */
function collectTextUnits(
  output: LlmOutput,
): { label: string; text: string; kind: LeakKind }[] {
  const units: { label: string; text: string; kind: LeakKind }[] = [];
  if (output.shortTitle?.trim()) {
    units.push({ label: "shortTitle", text: output.shortTitle, kind: "short" });
  }
  if (output.caption?.trim()) {
    units.push({ label: "caption", text: output.caption, kind: "text" });
  }
  (output.slides ?? []).forEach((s, i) => {
    const label = `slide ${i + 1}`;
    // Gancho e rótulos são curtos: 1 marcador de inglês já é vazamento.
    const short = [s.lead, s.eyebrow, s.stat?.label].filter(Boolean).join(" ");
    if (short.trim()) {
      units.push({ label: `${label} (gancho)`, text: short, kind: "short" });
    }
    // A citação é avaliada SOZINHA: dentro do slide ela se diluía e escapava.
    if (s.quote?.text?.trim()) {
      units.push({
        label: `${label} (citação)`,
        text: s.quote.text,
        kind: "quote",
      });
    }
    const body = [
      s.body,
      s.stat?.supporting,
      s.comparison?.leftDetail,
      s.comparison?.rightDetail,
      s.quote?.role,
    ]
      .filter(Boolean)
      .join(" ");
    if (body.trim()) units.push({ label, text: body, kind: "text" });
  });
  return units;
}

/** Arquétipo efetivo do slide para fins de checagem de variedade — mesmo fallback de `resolveArchetype` no template. */
function effectiveSlideType(slide: SlideContent, isLast: boolean): string {
  if (slide.slideType) return slide.slideType;
  return isLast ? "closing" : "context";
}

/**
 * Pontua um `LlmOutput` contra os critérios do prompt (100 pontos).
 * Função pura — sem I/O, sem efeitos colaterais.
 *
 * `sourceText`, quando informado, habilita o gate de originalidade (R2) —
 * compara o texto gerado contra o texto-fonte por sobreposição de shingles.
 * Sem `sourceText`, esse gate é pulado (pontuação plena, sem penalidade —
 * nunca puna por falta de dado que o chamador não tinha).
 *
 * Threshold de aprovação: 90 pontos. `language` e `originality` reprovados
 * aplicam um teto rígido no total (`hardCap`) — não são pontos que outras
 * dimensões possam compensar, porque R0/R2 são regras não-negociáveis do
 * prompt: um post em inglês ou copiado da fonte não "passa" só por ter CTA e
 * hashtags corretos.
 */
export function scoreOutput(
  output: LlmOutput,
  target: ContentTarget,
  handle: string,
  sourceText?: string,
  /** Referência temporal para o guarda de anos (hoje e data da notícia). */
  yearContext?: YearContext,
  /** Tudo que o modelo leu (título e fontes correlatas), para as citações. */
  attributionSource: string | undefined = sourceText,
): ScoreResult {
  const violations: string[] = [];
  const slides = output.slides ?? [];
  let hardCap = 100;

  // ─── 1. Contagem de slides (15 pts) ───────────────────────────────────────
  // Faixa, não número exato (DEC-033): o modelo usa os slides que os fatos
  // sustentam — cobrar um total fixo era o que empurrava para o enchimento.
  let slideCount = 0;
  const minSlides = Math.min(target.minSlideCount, target.slideCount);
  if (slides.length >= minSlides && slides.length <= target.slideCount) {
    slideCount = 15;
  } else {
    violations.push(
      `Slides: esperado de ${minSlides} a ${target.slideCount}, obtido ${slides.length}`,
    );
  }

  // ─── 2. Qualidade dos leads (20 pts) ──────────────────────────────────────
  // Penalidade proporcional ao número de slides para não punir mais em carrosséis longos.
  const leadPtsPerViolation = slides.length > 0 ? 20 / slides.length : 20;
  // Sem slides não há como ganhar pontos de lead ou body — começa em 0.
  let leadQuality = slides.length > 0 ? 20 : 0;
  for (let i = 0; i < slides.length; i++) {
    const lead = (slides[i]?.lead ?? "").trim();
    if (!lead) {
      leadQuality -= leadPtsPerViolation;
      violations.push(`Slide ${i + 1}: lead vazio`);
    } else if (BANNED_LEADS.has(normalizeForBanCheck(lead))) {
      leadQuality -= leadPtsPerViolation;
      violations.push(`Slide ${i + 1}: lead proibido — "${lead}"`);
    } else {
      // Lead é GANCHO (3–8 palavras). Frase inteira no lead obriga o template a
      // encolher ou cortar o texto; rótulo de uma palavra não diz nada.
      const leadWords = lead.split(/\s+/).filter(Boolean).length;
      const problem = leadProblem(lead);
      if (problem === "long") {
        leadQuality -= leadPtsPerViolation;
        violations.push(
          `Slide ${i + 1}: lead com ${leadWords} palavras (máx. ${LEAD_MAX_WORDS}) — gancho de 3 a 8 palavras; a explicação vai no texto do slide`,
        );
      } else if (problem === "short") {
        leadQuality -= leadPtsPerViolation;
        violations.push(
          `Slide ${i + 1}: lead de uma palavra só — "${lead}"; escreva um gancho de 3 a 8 palavras`,
        );
      }
    }
  }
  leadQuality = Math.max(0, Math.round(leadQuality));

  // ─── 3. Tamanho dos bodies (20 pts) ───────────────────────────────────────
  const bodyPtsPerViolation = slides.length > 0 ? 20 / slides.length : 20;
  let bodyLength = slides.length > 0 ? 20 : 0;
  for (let i = 0; i < slides.length; i++) {
    const body = (slides[i]?.body ?? "").trim();
    const isClosing =
      i === slides.length - 1 &&
      slides.length > 1 &&
      effectiveSlideType(slides[i]!, true) === "closing";
    if (isClosing) {
      // Fechamento tem faixa própria (DEC-046): o mínimo dos slides de corpo
      // empurrava o modelo a encher o fim com resumo da notícia.
      const words = closingContent(body, handle)
        .split(/\s+/)
        .filter(Boolean).length;
      if (words < CLOSING_MIN_WORDS || words > CLOSING_MAX_WORDS) {
        bodyLength -= bodyPtsPerViolation;
        violations.push(
          `Último slide: ${words} palavras (faixa: ${CLOSING_MIN_WORDS}–${CLOSING_MAX_WORDS}, sem contar o "Siga") — consequência + pergunta + CTA`,
        );
      }
      continue;
    }
    const wordCount = body.split(/\s+/).filter(Boolean).length;
    if (wordCount < target.minWordsPerSlide) {
      bodyLength -= bodyPtsPerViolation;
      violations.push(
        `Slide ${i + 1}: body com ${wordCount} palavras (mínimo: ${target.minWordsPerSlide})`,
      );
    } else if (wordCount > target.maxWordsPerSlide) {
      // Acima do teto o template precisa de fonte pequena ou corta o fim:
      // melhor o modelo enxugar.
      bodyLength -= bodyPtsPerViolation;
      violations.push(
        `Slide ${i + 1}: body com ${wordCount} palavras (máximo: ${target.maxWordsPerSlide}) — enxugue mantendo fato, causa e consequência`,
      );
    }
  }
  bodyLength = Math.max(0, Math.round(bodyLength));

  // ─── 4. Último slide (20 pts): "Siga" 5 + pergunta própria 5 + CTA 5 + ─────
  //        consequência em vez de resumo 5 (DEC-046)
  const lastSlide = slides[slides.length - 1];
  const lastBody = (lastSlide?.body ?? "").toLowerCase();
  let lastSlideScore = 0;

  const handleNorm = handle.toLowerCase().replace(/^@/, "");
  if (
    lastBody.includes(handleNorm) ||
    lastBody.includes(handle.toLowerCase())
  ) {
    lastSlideScore += 5;
  } else {
    violations.push(`Último slide: CTA com "${handle}" ausente`);
  }
  const closing = checkClosing(slides, output.shortTitle ?? "", handle);
  lastSlideScore += closing.points;
  violations.push(...closing.violations);
  // Teto (DEC-046): sem ele os pontos do fechamento eram compensados pelas
  // outras dimensões e um post terminando em resumo ainda tirava 100 — a
  // esteira nunca tentava de novo.
  if (lastSlideScore < 20) hardCap = Math.min(hardCap, 88);

  // ─── 5. Caption (10 pts) ──────────────────────────────────────────────────
  let caption = 0;
  const captionText = output.caption ?? "";
  if (/fonte:/i.test(captionText)) {
    caption += 5;
  } else {
    violations.push('Caption: atribuição "Fonte:" ausente');
  }
  if (captionText.length >= target.captionMinChars) {
    caption += 5;
  } else {
    violations.push(
      `Caption: ${captionText.length} chars (mínimo: ${target.captionMinChars})`,
    );
  }

  // ─── 6. Hashtags (5 pts) ──────────────────────────────────────────────────
  const hashCount = (output.hashtags ?? []).length;
  let hashtags = 0;
  if (hashCount >= 5 && hashCount <= 8) {
    hashtags = 5;
  } else {
    violations.push(`Hashtags: ${hashCount} (esperado: 5–8)`);
  }

  // ─── 7. shortTitle (5 pts) ────────────────────────────────────────────────
  let shortTitle = 0;
  const titleText = (output.shortTitle ?? "").trim();
  if (!titleText) {
    violations.push("shortTitle: vazio");
  } else if (titleText.split(/\s+/).length > 12) {
    violations.push(
      `shortTitle: ${titleText.split(/\s+/).length} palavras (máx: 12)`,
    );
  } else {
    shortTitle = 5;
  }

  // Unidades avaliadas SEPARADAMENTE (shortTitle, caption, cada slide) — um
  // único slide vazando inglês ou copiado da fonte não pode se diluir na
  // média de um carrossel de 4-9 slides e escapar do gate (ver docstring de
  // `collectTextUnits`).
  const textUnits = collectTextUnits(output);

  // ─── 8. Idioma PT-BR (20 pts, R0) — gate rígido ───────────────────────────
  // Não é ponto que outra dimensão compensa: inglês vazando é reprovação, ponto.
  let language = 20;
  const englishUnits = textUnits
    .map((u) => ({ u, leak: englishLeak(u.text, u.kind) }))
    .filter((x) => x.leak.leaked);
  if (englishUnits.length > 0) {
    language = 0;
    hardCap = Math.min(hardCap, 40);
    violations.push(
      `R0 violado: conteúdo em inglês detectado em ${englishUnits
        .map(
          ({ u, leak }) =>
            `${u.label}${leak.evidence.length ? ` ("${leak.evidence.slice(0, 3).join('", "')}")` : ""}`,
        )
        .join(", ")} — traduza para português do Brasil`,
    );
  }

  // ─── 9. Originalidade (15 pts, R2) — gate rígido quando há sourceText ─────
  let originality = 15;
  if (sourceText) {
    const overlaps = textUnits.map((u) => ({
      label: u.label,
      ratio: copyOverlapRatio(u.text, sourceText),
    }));
    const worst = overlaps.reduce((a, b) => (b.ratio > a.ratio ? b : a), {
      label: "",
      ratio: 0,
    });
    if (worst.ratio > 0.25) {
      originality = 0;
      hardCap = Math.min(hardCap, 50);
      violations.push(
        `R2 violado em ${worst.label}: ${Math.round(worst.ratio * 100)}% do texto é cópia literal (trechos de 8 palavras idênticos) da fonte — reescreva com palavras próprias, de forma didática`,
      );
    } else if (worst.ratio > 0.1) {
      originality = 7;
      violations.push(
        `R2 em risco em ${worst.label}: ${Math.round(worst.ratio * 100)}% do texto repete trechos literais da fonte — parafraseie mais`,
      );
    }
  }

  // ─── 10. Variedade de arquétipo (10 pts, brand guide sec 8) ───────────────
  let archetypeVariety = 10;
  if (slides.length > 0) {
    const types = slides.map((s, i) =>
      effectiveSlideType(s, i === slides.length - 1),
    );
    let run = 1;
    let hasRepeat = false;
    for (let i = 1; i < types.length; i++) {
      run = types[i] === types[i - 1] ? run + 1 : 1;
      if (run > 2) hasRepeat = true;
    }
    if (hasRepeat) {
      archetypeVariety -= 6;
      violations.push(
        "Arquétipo repetido mais de 2 vezes seguidas (brand guide sec 8) — varie contexto/estatística/comparação/citação",
      );
    }

    const richTypes = new Set(["stat", "comparison", "quote"]);
    const hasRichArchetype = types.some((t) => richTypes.has(t));
    if (target.slideCount >= 4 && !hasRichArchetype) {
      archetypeVariety -= 4;
      violations.push(
        "Nenhum arquétipo rico (estatística/comparação/citação) usado apesar do carrossel ter espaço para isso",
      );
    }
    archetypeVariety = Math.max(0, archetypeVariety);
  }

  // ─── 11. Clareza didática (R6) — penalidade até 10 pts ─────────────────────
  const clarityPerSlide = slides.length > 0 ? 10 / slides.length : 0;
  let clarity = 10;
  slides.forEach((s, i) => {
    const issues = clarityIssues(`Slide ${i + 1}`, s.body ?? "");
    if (issues.length > 0) {
      clarity -= clarityPerSlide;
      violations.push(...issues.map((x) => `Clareza — ${x.message}`));
    }
  });
  const captionIssues = clarityIssues(
    "Legenda",
    (output.caption ?? "").replace(/\s*Fonte:[\s\S]*$/i, ""),
    4,
  );
  if (captionIssues.length > 0) {
    clarity -= 2;
    violations.push(...captionIssues.map((x) => `Clareza — ${x.message}`));
  }
  clarity = Math.max(0, Math.round(clarity));

  // ─── 12. Anos sem lastro (R1, DEC-032) — só com texto-fonte ────────────────
  let yearGuard = 10;
  if (sourceText) {
    const postText = textUnits.map((u) => u.text).join("\n");
    const bad = unsupportedYears(postText, sourceText, yearContext);
    if (bad.length > 0) {
      yearGuard = 0;
      hardCap = Math.min(hardCap, 85);
      const hoje = (yearContext?.today ?? new Date()).getFullYear();
      violations.push(
        `Ano ${bad.join(", ")} não aparece na matéria (R1) — hoje é ${hoje}; não suponha o ano e use só anos que estão no texto-fonte`,
      );
    }
  }

  // ─── 13. Repetição entre slides (DEC-033) ──────────────────────────────────
  let repetition = 10;
  const repeated = repeatedSlidePairs(slides, output.shortTitle ?? "");
  if (repeated.length > 0) {
    repetition = Math.max(0, 10 - repeated.length * 5);
    hardCap = Math.min(hardCap, 85);
    violations.push(
      `Repetição: ${repeated
        .map(
          (p) => `slides ${p.a + 1} e ${p.b + 1} ("${p.shared.join('", "')}")`,
        )
        .join(
          "; ",
        )} dizem a mesma coisa — cada slide traz um fato NOVO; se os fatos acabarem, use menos slides`,
    );
  }

  // ─── 14. Unidade trocada (R1, DEC-033) — só com texto-fonte ─────────────────
  let factGuard = 10;
  if (sourceText) {
    const postText = textUnits.map((u) => u.text).join("\n");
    const swapped = quantityMismatches(postText, sourceText);
    if (swapped.length > 0) {
      factGuard = 0;
      hardCap = Math.min(hardCap, 70);
      violations.push(
        `Número trocado (R1): ${swapped
          .map((m) => `"${m.post}" — a matéria diz "${m.source}"`)
          .join(
            "; ",
          )} — copie a quantidade e a unidade exatamente como estão no texto`,
      );
    }
  }

  // Declaração sem lastro (R1): conta no mesmo item dos números e das citações.
  if (attributionSource) {
    const invented = unsupportedAttributions(output, attributionSource);
    if (invented.length > 0) {
      factGuard = 0;
      hardCap = Math.min(hardCap, 50);
      violations.push(
        `Atribuição inventada (R1): ${invented.join("; ")} — a matéria não cita essa pessoa; não atribua fala a quem não está no texto`,
      );
    }
  }

  // ─── 15. Enquadramento (R9, DEC-038) ───────────────────────────────────────
  let framing = 10;
  const heavy = heavySlides(slides);
  if (heavy.length > 0) {
    framing -= Math.min(6, heavy.length * 3);
    violations.push(
      `Enquadramento (R9): ${heavy
        .map(
          (h) =>
            `slide ${h.index + 1} tem ${h.numbers.length} números (${h.numbers.join(", ")})`,
        )
        .join(
          "; ",
        )} — no máximo ${MAX_NUMBERS_PER_SLIDE} por slide; deixe só os que sustentam a mensagem central`,
    );
  }
  const alarm = unsupportedAlarmTerms(
    textUnits.map((u) => u.text).join("\n"),
    sourceText,
  );
  if (alarm.length > 0) {
    framing = Math.max(0, framing - 5);
    violations.push(
      `Enquadramento (R9): vocabulário de urgência/medo que a matéria não usa ("${alarm.join('", "')}") — enquadre pelo que o fato sustenta, sem alarme`,
    );
  }
  if (framing < 10) hardCap = Math.min(hardCap, 85);

  const rawTotal =
    slideCount +
    leadQuality +
    bodyLength +
    lastSlideScore +
    caption +
    hashtags +
    shortTitle +
    language +
    originality +
    archetypeVariety +
    (clarity - 10) +
    (yearGuard - 10) +
    (repetition - 10) +
    (factGuard - 10) +
    (framing - 10);
  const total = Math.min(100, hardCap, rawTotal);

  return {
    total,
    passed: total >= QUALITY_MIN_SCORE,
    breakdown: {
      slideCount,
      leadQuality,
      bodyLength,
      lastSlide: lastSlideScore,
      caption,
      hashtags,
      shortTitle,
      language,
      originality,
      archetypeVariety,
      clarity,
      yearGuard,
      repetition,
      factGuard,
      framing,
    },
    violations,
  };
}
