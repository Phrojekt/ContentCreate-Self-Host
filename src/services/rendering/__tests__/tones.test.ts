import { describe, expect, it } from "vitest";

import { PALETTES, matchPalette } from "@/constants/palettes";
import { resolveSettings, themesFromSettings } from "@/lib/settings-schema";
import {
  contrast,
  lightTones,
  parseDisplayNumber,
} from "@/services/rendering/template-kit";

describe("parseDisplayNumber (gráficos do Infográfico)", () => {
  it.each([
    ["1,4 dia", 1.4],
    ["3 dias", 3],
    ["−52%", -52],
    ["40%", 40],
    ["US$ 2,3 bi", 2.3],
    ["2.300 empresas", 2300],
    ["3×", 3],
  ])("%s → %s", (input, expected) => {
    expect(parseDisplayNumber(input)).toBe(expected);
  });

  it("sem número → null (o gráfico não é desenhado)", () => {
    expect(parseDisplayNumber("muito mais rápido")).toBeNull();
  });
});

describe("paletas prontas", () => {
  for (const p of PALETTES) {
    it(`${p.name}: título/fundo e tinta/papel com contraste ≥ 4,5:1`, () => {
      expect(
        contrast(p.tones.title, p.tones.background),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(p.tones.muted, p.tones.background),
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.tones.ink, p.tones.paper)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.tones.inkMuted, p.tones.paper)).toBeGreaterThanOrEqual(
        4.5,
      );
    });
  }

  it("a paleta Grafite é o padrão de fábrica", () => {
    expect(matchPalette(resolveSettings(null).colors)).toBe("grafite");
  });
});

describe("tons claros editáveis", () => {
  it("registro salvo antes dos tons claros mantém as cores escuras do dono", () => {
    const s = resolveSettings({
      colors: {
        background: "#101010",
        surface: "#202020",
        grid: "#303030",
        title: "#FAFAFA",
        muted: "#999999",
      },
    });
    expect(s.colors.background).toBe("#101010");
    expect(s.colors.paper).toBe("#F5F2EA");
  });

  it("os tons claros salvos chegam ao tema de cada categoria", () => {
    const s = resolveSettings(null);
    s.colors.paper = "#FFFFFF";
    s.colors.ink = "#000000";
    const theme = themesFromSettings(s)["default"]!;
    expect(lightTones(theme).paper).toBe("#FFFFFF");
    expect(lightTones(theme).ink).toBe("#000000");
  });
});
