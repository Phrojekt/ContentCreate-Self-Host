import type { NewsItem } from "@/types";

/**
 * Seleciona as `topN` notícias mais recentes dentro da janela de recência.
 * Função pura — `now` é injetável para facilitar testes.
 *
 * Critério de ordenação (maior prioridade primeiro):
 * 1. Artigos com conteúdo completo extraído (`content` ≥ 500 chars) — menos
 *    alucinação do LLM porque há dados reais para trabalhar.
 * 2. Dentro de cada grupo, os mais recentes primeiro.
 */
export function selectTopN(
  items: NewsItem[],
  topN: number,
  recencyHours: number,
  now = new Date(),
): NewsItem[] {
  const MIN_RICH_CONTENT = 500;
  const cutoffMs = now.getTime() - recencyHours * 60 * 60 * 1000;
  return [...items]
    .filter((item) => item.publishedAt.getTime() >= cutoffMs)
    .sort((a, b) => {
      const aRich = (a.content?.length ?? 0) >= MIN_RICH_CONTENT ? 1 : 0;
      const bRich = (b.content?.length ?? 0) >= MIN_RICH_CONTENT ? 1 : 0;
      if (bRich !== aRich) return bRich - aRich; // conteúdo rico primeiro
      return b.publishedAt.getTime() - a.publishedAt.getTime(); // recência como desempate
    })
    .slice(0, topN);
}

/**
 * `true` quando a própria página do artigo diz que ele é bem mais antigo que a
 * janela de recência (DEC-032) — matéria republicada pelo feed com data nova.
 * Tolerância de 2× a janela: datas de página costumam vir só com o dia, e
 * portais atualizam o carimbo de matérias recentes. Sem `pageDate` → não é
 * considerada antiga (não há prova).
 */
export function isStaleByPageDate(
  item: NewsItem,
  recencyHours: number,
  now = new Date(),
): boolean {
  if (!item.pageDate) return false;
  return item.pageDate.getTime() < now.getTime() - recencyHours * 2 * 3_600_000;
}
