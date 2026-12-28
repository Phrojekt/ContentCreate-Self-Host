import { describe, expect, it } from "vitest";

import {
  checkClosing,
  finalizeClosing,
  followLine,
} from "@/services/llm/closing";
import type { SlideContent } from "@/types";

const PROFILE = { handle: "@ekolettria", niche: "IA & Dados" };
const TITLE = "Telegram lança feed sem algoritmo viciante";

const earlier: SlideContent[] = [
  {
    slideType: "context",
    lead: "O feed cronológico do Telegram",
    body: "O Telegram lançou um feed que mostra postagens em ordem cronológica, com tags de temas favoritos, tradução em tempo real e conversão de fala para texto.",
  },
];

function closing(
  body: string,
  extra: Partial<SlideContent> = {},
): SlideContent[] {
  return [
    ...earlier,
    {
      slideType: "closing",
      lead: "Quem cria disputa atenção sozinho",
      body,
      ...extra,
    },
  ];
}

describe("finalizeClosing", () => {
  it("troca o rótulo RESUMO e garante a linha 'Siga' exata, tirando variações", () => {
    const out = finalizeClosing(
      closing("Isso muda o jogo? Siga @ekolettria para mais insights.", {
        eyebrow: "RESUMO",
      }),
      PROFILE,
    );
    const last = out.at(-1)!;
    expect(last.eyebrow).toBe("E AGORA?");
    expect(last.body).toBe(
      `Isso muda o jogo? ${followLine("@ekolettria", "IA & Dados")}`,
    );
  });

  it("acrescenta o 'Siga' quando falta e mantém rótulo específico", () => {
    const out = finalizeClosing(
      closing("Vale testar. Salve este post.", { eyebrow: "PARA O SEU TIME" }),
      PROFILE,
    );
    expect(out.at(-1)!.eyebrow).toBe("PARA O SEU TIME");
    expect(out.at(-1)!.body).toMatch(/Salve este post\. Siga @ekolettria/);
  });

  it("não mexe quando o último slide é de outro arquétipo", () => {
    const slides: SlideContent[] = [
      ...earlier,
      { slideType: "stat", lead: "x", body: "y" },
    ];
    expect(finalizeClosing(slides, PROFILE)).toBe(slides);
  });
});

describe("checkClosing", () => {
  it("fechamento bom: consequência + pergunta própria + CTA → 15 pontos", () => {
    const r = checkClosing(
      closing(
        "Quem cria conteúdo vai disputar atenção sem a ajuda do algoritmo. No seu perfil, o feed cronológico pede mais frequência ou posts mais caprichados? Manda para quem cuida das redes no seu time. " +
          followLine("@ekolettria", "IA & Dados"),
      ),
      TITLE,
      "@ekolettria",
    );
    expect(r.violations).toEqual([]);
    expect(r.points).toBe(15);
  });

  it("resumo da notícia (várias frases, fatos repetidos) é cobrado", () => {
    const r = checkClosing(
      closing(
        "O Telegram lançou um feed cronológico com tags de temas favoritos. Além disso ganhou tradução em tempo real e conversão de fala para texto.",
      ),
      TITLE,
      "@ekolettria",
    );
    expect(r.violations.some((v) => v.includes("resume a notícia"))).toBe(true);
    expect(r.violations.some((v) => v.includes("pergunta"))).toBe(true);
    expect(r.violations.some((v) => v.includes("CTA primário"))).toBe(true);
    expect(r.points).toBe(0);
  });

  it("pergunta pronta do prompt antigo não conta", () => {
    const r = checkClosing(
      closing(
        "Quem cria conteúdo perde o empurrão do algoritmo. Você adotaria isso no seu time agora ou esperaria mais evidências? Salve para consultar depois.",
      ),
      TITLE,
      "@ekolettria",
    );
    expect(r.violations.some((v) => v.includes("pergunta pronta"))).toBe(true);
    expect(r.points).toBe(10);
  });

  it("gancho que repete o título ou é etiqueta vira aviso", () => {
    const r = checkClosing(
      closing("Vale testar. Isso ou aquilo? Salve.", { lead: "Conclusão" }),
      TITLE,
      "@ekolettria",
    );
    expect(r.violations.some((v) => v.includes('gancho "Conclusão"'))).toBe(
      true,
    );
  });
});
