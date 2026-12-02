// Verificação de CLAREZA DIDÁTICA (R6 — prompt.ts). Puro e determinístico:
// pega os defeitos de escrita que o leitor sente e o LLM repete — frases
// telegráficas, ideias soltas sem conectivo, frases de efeito que não
// explicam nada e muletas que só ocupam espaço. As mensagens voltam ao LLM
// como feedback corretivo, por isso dizem COMO corrigir.

/** Conectivos que amarram uma ideia à outra (causa, consequência, contraste…). */
const CONNECTIVES = [
  "porque",
  "pois",
  "já que",
  "como resultado",
  "por isso",
  "por causa",
  "portanto",
  "assim",
  "logo",
  "então",
  "ou seja",
  "isto é",
  "na prática",
  "com isso",
  "dessa forma",
  "desse modo",
  "mas",
  "porém",
  "no entanto",
  "só que",
  "enquanto",
  "embora",
  "apesar",
  "mesmo assim",
  "além disso",
  "também",
  "por exemplo",
  "como",
  "quando",
  "se ",
  "para que",
  "o que significa",
  "por trás disso",
  "o detalhe é",
  "em vez de",
  "ao contrário",
  "depois",
  "antes",
  "até",
];

/** Frases de efeito que afirmam sem explicar (o leitor termina sem saber o quê). */
const EMPTY_CLAIMS = [
  "isso muda tudo",
  "muda o jogo",
  "o jogo mudou",
  "divisor de águas",
  "um novo capítulo",
  "nova era",
  "abre portas",
  "abre caminho para o futuro",
  "o céu é o limite",
  "veio para ficar",
  "o futuro é agora",
  "não é pouca coisa",
  "e isso é só o começo",
  "fica a dica",
];

/** Muletas que ocupam espaço sem acrescentar (docs/brain/linguagem.md sec 3). */
const FILLERS = [
  "vale ressaltar que",
  "vale destacar que",
  "é importante destacar que",
  "é importante ressaltar que",
  "é importante lembrar que",
  "nesse sentido",
  "dito isso",
  "cabe ressaltar",
  "não podemos deixar de",
];

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/**
 * Frases: corta só em pontuação final SEGUIDA de espaço — pontos dentro de
 * um token (`@ia.e.dados`, `gpt-4.1`, `U.S.`, "2.300") não quebram a frase.
 */
export function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[a-zA-ZÀ-ÿ]/.test(s));
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);

export interface ClarityIssue {
  /** Rótulo do trecho (ex.: "slide 3"). */
  where: string;
  message: string;
}

/**
 * Problemas de clareza de UM parágrafo. `minSentencesForConnective`: abaixo
 * disso não se exige conectivo (uma frase só não precisa ligar ideias).
 */
export function clarityIssues(
  where: string,
  text: string,
  minSentencesForConnective = 3,
): ClarityIssue[] {
  const issues: ClarityIssue[] = [];
  const clean = text.trim();
  if (!clean) return issues;
  const sentences = sentencesOf(clean);
  const n = norm(clean);

  // Fragmentos telegráficos: "Mais velocidade. Menos custo." (≤ 3 palavras,
  // sem ser pergunta). Um isolado pode ser ênfase; dois ou mais é tópico solto.
  const fragments = sentences.filter(
    (s) => !s.endsWith("?") && words(s).length <= 3,
  );
  if (fragments.length >= 2) {
    issues.push({
      where,
      message: `${where}: frases telegráficas (${fragments
        .slice(0, 3)
        .map((f) => `"${f}"`)
        .join(
          ", ",
        )}) — escreva frases completas, com sujeito e verbo, e explique a ideia`,
    });
  }

  // Ideias soltas: 3+ frases sem nenhum conectivo ligando uma à outra.
  if (sentences.length >= minSentencesForConnective) {
    const hasConnective = CONNECTIVES.some((c) => n.includes(norm(c)));
    if (!hasConnective) {
      issues.push({
        where,
        message: `${where}: frases soltas, sem conectivos — ligue as ideias com "porque", "por isso", "ou seja", "mas", "na prática"`,
      });
    }
  }

  const empty = EMPTY_CLAIMS.find((c) => n.includes(norm(c)));
  if (empty) {
    issues.push({
      where,
      message: `${where}: frase de efeito sem explicação ("${empty}") — troque pelo fato concreto e pela consequência`,
    });
  }

  const filler = FILLERS.find((c) => n.includes(norm(c)));
  if (filler) {
    issues.push({
      where,
      message: `${where}: muleta "${filler}" — corte e vá direto ao ponto`,
    });
  }

  return issues;
}
