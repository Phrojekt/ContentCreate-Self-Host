import { describe, expect, it } from "vitest";

import { TEMPLATE_STYLES } from "@/constants/rendering";
import { sampleCarousel } from "@/lib/brand-sample";
import { draftEditSchema } from "@/services/publishing/edit-draft";
import { resolveSettings, settingsSchema } from "@/lib/settings-schema";
import { buildTemplate } from "@/services/rendering/template";
import {
  contrast,
  inkFor,
  readableOn,
  type TemplateNode,
} from "@/services/rendering/template-kit";
import type { PostFormat, RenderTheme } from "@/types";

const theme: RenderTheme = {
  fontFamily: "Inter",
  brand: "IA & Dados",
  categoryLabel: "ANALYTICS",
  colors: {
    background: "#0A0C12",
    surface: "#12151F",
    grid: "#1E2230",
    title: "#EDF1FA",
    muted: "#7C879E",
    accent: "#2DD4BF",
    overlay: "rgba(10, 12, 18, 0.78)",
  },
};

function texts(node: TemplateNode): string[] {
  const c = node.props.children;
  if (typeof c === "string") return [c];
  return Array.isArray(c) ? c.flatMap(texts) : [];
}

function rootBg(node: TemplateNode): unknown {
  return node.props.style.backgroundColor;
}

describe("estilos visuais (DEC-030)", () => {
  const formats: PostFormat[] = ["portrait", "square"];

  for (const style of TEMPLATE_STYLES) {
    for (const format of formats) {
      it(`${style.id} desenha os 6 arquétipos em ${format} sem perder conteúdo`, () => {
        const slides = sampleCarousel("data", style.id, "@perfil");
        for (const data of slides) {
          const tree = buildTemplate(data, format, theme);
          const all = texts(tree).join(" ");
          // Crédito da fonte em todo slide (DEC-008).
          expect(all).toContain("Exemplo fictício");
          if (data.stat) expect(all).toContain(data.stat.value);
          if (data.quote) expect(all).toContain(data.quote.author);
          if (data.comparison) {
            expect(all).toContain(data.comparison.leftValue);
            expect(all).toContain(data.comparison.rightValue);
          }
        }
      });
    }
  }

  it("estilo ausente ou desconhecido cai no terminal (fundo escuro da marca)", () => {
    const [cover] = sampleCarousel("data");
    const none = buildTemplate(cover!, "portrait", theme);
    const bogus = buildTemplate(
      { ...cover!, style: "nao-existe" as never },
      "portrait",
      theme,
    );
    expect(rootBg(none)).toBe(theme.colors.background);
    expect(rootBg(bogus)).toBe(theme.colors.background);
  });

  it("os estilos produzem layouts diferentes para o mesmo conteúdo", () => {
    const [cover] = sampleCarousel("data");
    const trees = TEMPLATE_STYLES.map((s) =>
      JSON.stringify(
        buildTemplate({ ...cover!, style: s.id }, "portrait", theme),
      ),
    );
    expect(new Set(trees).size).toBe(TEMPLATE_STYLES.length);
  });

  it("slide sem dados do arquétipo não quebra em nenhum estilo", () => {
    for (const s of TEMPLATE_STYLES) {
      const tree = buildTemplate(
        {
          shortTitle: "T",
          sourceCredit: "F",
          date: "hoje",
          body: "Corpo do slide.",
          slideType: "stat",
          style: s.id,
          position: { index: 2, total: 3 },
        },
        "portrait",
        theme,
      );
      expect(texts(tree).join(" ")).toContain("Corpo do slide.");
    }
  });
});

describe("cores legíveis nos estilos claros", () => {
  it("readableOn escurece um accent claro até 4.5:1 sobre papel", () => {
    const fixed = readableOn("#2DD4BF", "#F5F2EA");
    expect(contrast(fixed, "#F5F2EA")).toBeGreaterThanOrEqual(4.5);
  });

  it("readableOn mantém a cor quando já é legível", () => {
    expect(readableOn("#1E6B3E", "#FFFFFF")).toBe("#1E6B3E");
  });

  it("inkFor escolhe texto escuro sobre accent claro e claro sobre escuro", () => {
    expect(inkFor("#FFB020")).toBe("#0A0C12");
    expect(inkFor("#1B1F7A")).toBe("#FFFFFF");
  });
});

describe("contratos do estilo", () => {
  it("configuração sem `design` cai no estilo terminal", () => {
    expect(resolveSettings({}).design.style).toBe("terminal");
  });

  it("estilo inválido salvo no banco cai no padrão sem derrubar o resto", () => {
    const s = resolveSettings({ design: { style: "neon" } });
    expect(s.design.style).toBe("terminal");
  });

  it("settings aceitam todos os estilos do catálogo", () => {
    for (const st of TEMPLATE_STYLES) {
      const parsed = settingsSchema.shape.design.safeParse({ style: st.id });
      expect(parsed.success).toBe(true);
    }
  });

  it("edição do rascunho aceita estilo, null (padrão) e recusa desconhecido", () => {
    expect(
      draftEditSchema.safeParse({ templateStyle: "manchete" }).success,
    ).toBe(true);
    expect(draftEditSchema.safeParse({ templateStyle: null }).success).toBe(
      true,
    );
    expect(draftEditSchema.safeParse({ templateStyle: "neon" }).success).toBe(
      false,
    );
  });
});

function hasImage(node: TemplateNode, src: string): boolean {
  if (node.type === "img" && node.props.src === src) return true;
  const c = node.props.children;
  return Array.isArray(c) ? c.some((k) => hasImage(k, src)) : false;
}

describe("foto de apoio nos slides de contexto (DEC-037)", () => {
  const photo = "data:image/jpeg;base64,AAAA";
  for (const style of TEMPLATE_STYLES) {
    it(`${style.id} mostra a foto interna no retrato`, () => {
      const tree = buildTemplate(
        {
          shortTitle: "Telegram lança feed",
          sourceCredit: "Fonte",
          date: "03/12/2026",
          style: style.id,
          slideType: "context",
          eyebrow: "NOVO FEED",
          lead: "Feed sem algoritmo",
          body: "O Telegram lançou um feed de notícias sem algoritmo viciante. A ideia é informar sem prender a atenção.",
          supportImageUrl: photo,
          position: { index: 2, total: 5 },
        },
        "portrait",
        theme,
      );
      expect(hasImage(tree, photo)).toBe(true);
    });
  }
});
