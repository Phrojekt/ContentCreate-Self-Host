import { describe, expect, it } from "vitest";

import {
  countEnglishMarkers,
  englishLeak,
  findEnglishWords,
  fixKnownEnglishTerms,
  looksLikeEnglish,
} from "@/services/llm/language-check";

describe("looksLikeEnglish", () => {
  it("não sinaliza texto em PT-BR", () => {
    const samples = [
      "O modelo de linguagem reduziu o tempo de análise de dados em 40% segundo o estudo da Stanford, que acompanhou doze times de analytics ao longo de noventa dias.",
      "Não substituímos o analista. Removemos a parte do trabalho que nenhum analista gosta de fazer, disse a executiva durante o evento em São Paulo.",
      "Você adotaria isso no seu time agora ou esperaria mais evidências? Siga @ia.e.dados para não perder o que vale a sua atenção em IA e Dados.",
    ];
    for (const s of samples) expect(looksLikeEnglish(s)).toBe(false);
  });

  it("sinaliza texto em inglês", () => {
    const samples = [
      "The company announced that their new model would reduce the time researchers need to analyze large datasets, according to a study released this week.",
      "This is a huge deal because it changes how companies think about their data pipelines, and analysts say the impact will be significant.",
    ];
    for (const s of samples) expect(looksLikeEnglish(s)).toBe(true);
  });

  it("ignora textos curtos (< 6 palavras) — amostra pequena não é confiável", () => {
    expect(looksLikeEnglish("The end.")).toBe(false);
  });

  it("nomes próprios/siglas isolados não disparam falso positivo", () => {
    expect(
      looksLikeEnglish(
        "A OpenAI lançou o GPT-5 com foco em raciocínio para desenvolvedores.",
      ),
    ).toBe(false);
  });
});

describe("countEnglishMarkers", () => {
  it("conta ocorrências com fronteira de palavra (não substring solta)", () => {
    // "the" não deve casar dentro de "there"/"other"
    expect(countEnglishMarkers("another other")).toBe(1); // só "other"
    expect(countEnglishMarkers("the the the")).toBe(3);
  });

  it("não casa dentro de palavra acentuada em português (\b não entende acento)", () => {
    expect(countEnglishMarkers("Apple libera notícias em tempo real")).toBe(0);
    expect(countEnglishMarkers("o que você tem a ver com isso")).toBe(0);
  });
});

describe("englishLeak (DEC-031)", () => {
  it("palavra de manchete em inglês solta no título é vazamento (caso 'countersues')", () => {
    const r = englishLeak(
      "OpenAI countersues Apple por supostos segredos comerciais",
      "short",
    );
    expect(r.leaked).toBe(true);
    expect(r.evidence).toContain("countersues");
  });

  it("citação em inglês é detectada sozinha, mesmo curta", () => {
    const r = englishLeak(
      "Apple set quite a trap for employees. Bright young minds thought they would work in Cupertino.",
      "quote",
    );
    expect(r.leaked).toBe(true);
  });

  it("citação em português não dispara", () => {
    expect(
      englishLeak(
        "A Apple armou uma armadilha para os funcionários: jovens talentos achavam que iriam trabalhar em Cupertino.",
        "quote",
      ).leaked,
    ).toBe(false);
  });

  it("títulos e textos em português, com anglicismos e nomes, não disparam", () => {
    for (const t of [
      "Apple libera notícias em tempo real com Siri AI",
      "Gemini 4 Neon supera Claude e ChatGPT",
      "A startup lançou o software com streaming de dados e novo benchmark.",
      "Microsoft Teams e Check Point entram no pacote de segurança.",
    ]) {
      expect(englishLeak(t, "short").leaked, t).toBe(false);
    }
  });

  it("palavras ambíguas só contam em minúsculas (Teams, Check)", () => {
    expect(findEnglishWords("Microsoft Teams")).toEqual([]);
    expect(findEnglishWords("the team teams up")).toEqual(["teams"]);
  });

  it("frase em inglês dentro de um texto longo em português é achada pela frase", () => {
    const text =
      "A OpenAI respondeu na Justiça e acusou a rival de práticas desleais, segundo os documentos do caso. " +
      "'Apple set quite a trap for employees and they would never leave.' " +
      "O caso segue em andamento e deve ser julgado no próximo ano pela corte federal.";
    expect(looksLikeEnglish(text)).toBe(true);
  });
});

describe("fixKnownEnglishTerms", () => {
  it("troca 'AI' isolado por 'IA' e nomes de lugares em inglês", () => {
    expect(fixKnownEnglishTerms("Suno expande para vídeos AI")).toBe(
      "Suno expande para vídeos IA",
    );
    expect(fixKnownEnglishTerms("A ação foi apresentada em California.")).toBe(
      "A ação foi apresentada na Califórnia.",
    );
  });

  it("não troca 'Hotel California' (título de música)", () => {
    expect(fixKnownEnglishTerms("eles entraram no Hotel California")).toBe(
      "eles entraram no Hotel California",
    );
  });

  it("não mexe em nome de empresa/produto com AI (Publish AI, Mistral AI, AI Overview)", () => {
    for (const t of [
      "Publish AI Desafia Convenções de RAG",
      "A Mistral AI levantou capital.",
      "O Google AI Overview chegou ao Brasil.",
      "USO DE AI NO TRABALHO",
    ]) {
      expect(fixKnownEnglishTerms(t)).toBe(t);
    }
  });

  it("troca AI minúsculo-contextual: no meio, no fim e no começo da frase", () => {
    expect(fixKnownEnglishTerms("Credenciais: o risco oculto das AI")).toBe(
      "Credenciais: o risco oculto das IA",
    );
    expect(fixKnownEnglishTerms("AI generativa chega ao varejo")).toBe(
      "IA generativa chega ao varejo",
    );
    expect(fixKnownEnglishTerms("o futuro (AI) já começou")).toBe(
      "o futuro (IA) já começou",
    );
  });

  it("não mexe em OpenAI, @handle nem siglas dentro de palavra", () => {
    expect(fixKnownEnglishTerms("OpenAI e @ia.e.dados e NVIDIA-AI")).toBe(
      "OpenAI e @ia.e.dados e NVIDIA-AI",
    );
  });
});
