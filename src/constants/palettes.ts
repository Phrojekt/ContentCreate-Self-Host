// Paletas prontas da Identidade (DEC-030). Cada uma define TODOS os tons
// base dos estilos — os escuros (Terminal, Manchete, Aurora, Noturno) e os
// claros (Editorial, Didático, Minimal, Jornal, Post, Suíço, Cartaz,
// Infográfico). A cor de destaque continua por categoria. Pares de texto
// calibrados para contraste ≥ 4,5:1 (teste em palettes.test.ts).

export interface BaseTones {
  background: string;
  surface: string;
  grid: string;
  title: string;
  muted: string;
  paper: string;
  ink: string;
  inkMuted: string;
}

export const PALETTES: readonly {
  id: string;
  name: string;
  hint: string;
  tones: BaseTones;
}[] = [
  {
    id: "grafite",
    name: "Grafite",
    hint: "o padrão: preto azulado e papel creme",
    tones: {
      background: "#0A0C12",
      surface: "#12151F",
      grid: "#1E2230",
      title: "#EDF1FA",
      muted: "#7C879E",
      paper: "#F5F2EA",
      ink: "#15171C",
      inkMuted: "#555B66",
    },
  },
  {
    id: "marinho",
    name: "Marinho",
    hint: "azul profundo e papel gelo — institucional",
    tones: {
      background: "#0A1324",
      surface: "#101C33",
      grid: "#1C2B47",
      title: "#EEF3FB",
      muted: "#8C9DBA",
      paper: "#F2F5FA",
      ink: "#0D1A2D",
      inkMuted: "#4C5B72",
    },
  },
  {
    id: "floresta",
    name: "Floresta",
    hint: "verde quase preto e papel sálvia",
    tones: {
      background: "#0B1411",
      surface: "#111E19",
      grid: "#1D2E27",
      title: "#EDF4EF",
      muted: "#86A093",
      paper: "#F1F4EE",
      ink: "#12201A",
      inkMuted: "#4E5E55",
    },
  },
  {
    id: "ameixa",
    name: "Ameixa",
    hint: "vinho escuro e papel rosado",
    tones: {
      background: "#140C14",
      surface: "#1E141E",
      grid: "#2E2130",
      title: "#F6EEF4",
      muted: "#A592A5",
      paper: "#F8F2F3",
      ink: "#23141F",
      inkMuted: "#645460",
    },
  },
  {
    id: "terracota",
    name: "Terracota",
    hint: "marrom café e papel areia — quente",
    tones: {
      background: "#17110D",
      surface: "#221A14",
      grid: "#352920",
      title: "#F7EFE6",
      muted: "#AA988B",
      paper: "#F7EFE4",
      ink: "#241A13",
      inkMuted: "#665648",
    },
  },
  {
    id: "neutro",
    name: "Neutro",
    hint: "cinza puro e branco — sem temperatura",
    tones: {
      background: "#0F0F10",
      surface: "#18181A",
      grid: "#262628",
      title: "#F4F4F5",
      muted: "#8E8E93",
      paper: "#FAFAFA",
      ink: "#111111",
      inkMuted: "#5C5C60",
    },
  },
];

/** Paleta pronta que bate exatamente com os tons dados (ou null = personalizada). */
export function matchPalette(tones: BaseTones): string | null {
  const fields: (keyof BaseTones)[] = [
    "background",
    "surface",
    "grid",
    "title",
    "muted",
    "paper",
    "ink",
    "inkMuted",
  ];
  const key = (t: BaseTones) => fields.map((f) => t[f].toUpperCase()).join();
  const k = key(tones);
  return PALETTES.find((p) => key(p.tones) === k)?.id ?? null;
}
