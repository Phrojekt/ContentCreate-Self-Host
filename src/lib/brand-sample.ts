import type { PostData, TemplateStyle, TemplateVariant } from "@/types";

/**
 * Carrossel de DEMONSTRAÇÃO (fixo, fictício) usado na tela Marca (UI-25) e no
 * seletor de estilos (DEC-030): um exemplo de cada arquétipo, para comparar
 * os estilos com o mesmo conteúdo. Não é notícia real — o crédito diz isso.
 */
export function sampleCarousel(
  variant: TemplateVariant,
  style?: TemplateStyle,
  handle?: string,
): PostData[] {
  const base: PostData = {
    shortTitle: "Banco corta pela metade o tempo de análise de crédito com IA",
    sourceCredit: "Exemplo fictício",
    date: "1 de dezembro de 2026",
    variant,
    ...(style ? { style } : {}),
    ...(handle ? { handle } : {}),
  };
  const total = 6;
  return [
    {
      ...base,
      teaser:
        "O modelo resume o histórico do cliente antes de o analista abrir o caso — e quem decide continua sendo o analista.",
      position: { index: 1, total },
    },
    {
      ...base,
      slideType: "context",
      eyebrow: "O QUE ACONTECEU",
      lead: "O analista ganhou um resumo pronto",
      body: "O banco passou a usar um modelo de linguagem que lê extratos e contratos e entrega um resumo de uma página. Por isso, o analista já começa o caso sabendo onde estão os riscos, em vez de procurá-los página por página.",
      position: { index: 2, total },
    },
    {
      ...base,
      slideType: "stat",
      eyebrow: "O NÚMERO",
      lead: "Tempo médio por pedido",
      body: "",
      stat: {
        value: "−52%",
        label: "no tempo médio de análise de cada pedido de crédito",
        supporting: "Medido em 18 mil pedidos ao longo de seis meses.",
      },
      position: { index: 3, total },
    },
    {
      ...base,
      slideType: "comparison",
      eyebrow: "ANTES / DEPOIS",
      lead: "Onde o tempo foi parar",
      body: "",
      comparison: {
        leftLabel: "Antes",
        leftValue: "3 dias",
        leftDetail: "lendo documentos manualmente",
        rightLabel: "Agora",
        rightValue: "1,4 dia",
        rightDetail: "revisando o resumo do modelo",
      },
      position: { index: 4, total },
    },
    {
      ...base,
      slideType: "quote",
      eyebrow: "O QUE DISSERAM",
      lead: "",
      body: "",
      quote: {
        text: "O modelo não aprova ninguém. Ele tira do caminho a parte repetitiva para o analista pensar no que importa.",
        author: "Nome da Pessoa",
        role: "Cargo e organização citados na matéria",
      },
      position: { index: 5, total },
    },
    {
      ...base,
      slideType: "closing",
      eyebrow: "E AGORA?",
      lead: "A decisão continua humana",
      body: "A IA encurta a leitura, mas o analista ainda assina cada decisão. Na sua área, o resumo automático entra na triagem ou na decisão final? Manda para quem aprova crédito no seu time.",
      hashtags: ["credito", "ia", "bancos", "automacao", "dados"],
      position: { index: 6, total },
    },
  ];
}

/** Capa de demonstração (fixa, sem notícia real) por variante — tela Marca (UI-25). */
export function samplePostData(
  variant: TemplateVariant,
  style?: TemplateStyle,
): PostData {
  return sampleCarousel(variant, style)[0]!;
}
