// Renderiza um carrossel de demonstração (6 arquétipos) em CADA estilo visual
// (DEC-030) + uma prancha de contato por estilo, para comparar lado a lado.
// Saída em ./tmp/render-styles/ (gitignored).
//
//   npx tsx scripts/render-styles.ts [--format square|portrait] [--sem-foto]

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { TEMPLATE_STYLES } from "../src/constants/rendering.js";
import { sampleCarousel } from "../src/lib/brand-sample.js";
import type { PostData, PostFormat } from "../src/types/post.js";

const OUT_DIR = join(process.cwd(), "tmp", "render-styles");
const args = process.argv.slice(2);
const format: PostFormat = args.includes("square") ? "square" : "portrait";
const withPhoto = !args.includes("--sem-foto");

/** "Foto" sintética (gradiente) — evita depender de rede nas amostras. */
async function fakePhoto(): Promise<string> {
  const { Resvg } = await import("@resvg/resvg-js");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2B3A55"/><stop offset="0.55" stop-color="#5D7AA8"/>
      <stop offset="1" stop-color="#D9A86C"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#g)"/>
    <circle cx="880" cy="300" r="190" fill="#F4E3C1" opacity="0.55"/>
    <rect x="120" y="470" width="520" height="210" rx="18" fill="#101522" opacity="0.6"/>
  </svg>`;
  const png = new Resvg(svg).render().asPng();
  return `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
}

function carousel(photo: string | undefined): PostData[] {
  const slides = sampleCarousel("data", undefined, "@ia.e.dados");
  return photo
    ? slides.map((d, i) => (i === 0 ? { ...d, backgroundImageUrl: photo } : d))
    : slides;
}

async function main() {
  const { SatoriRenderer } =
    await import("../src/services/rendering/satori-renderer.js");
  const { default: satori } = await import("satori");
  const { Resvg } = await import("@resvg/resvg-js");
  mkdirSync(OUT_DIR, { recursive: true });
  const renderer = new SatoriRenderer();
  const photo = withPhoto ? await fakePhoto() : undefined;

  for (const style of TEMPLATE_STYLES) {
    const pngs: string[] = [];
    let w = 0;
    let h = 0;
    for (const [i, slide] of carousel(photo).entries()) {
      const img = await renderer.render(
        { ...slide, style: style.id },
        { format },
      );
      w = img.width;
      h = img.height;
      writeFileSync(join(OUT_DIR, `${style.id}-${i + 1}.png`), img.buffer);
      pngs.push(`data:image/png;base64,${img.buffer.toString("base64")}`);
    }
    // Prancha 3×2 a 30% — comparação rápida do ritmo do carrossel.
    const s = 0.3;
    const gap = 24;
    const sw = Math.round(w * s);
    const sh = Math.round(h * s);
    const sheetW = sw * 3 + gap * 4;
    const sheetH = sh * 2 + gap * 3;
    const svg = await satori(
      {
        type: "div",
        props: {
          style: {
            display: "flex",
            flexWrap: "wrap",
            gap,
            padding: gap,
            width: sheetW,
            height: sheetH,
            backgroundColor: "#C9C6BE",
          },
          children: pngs.map((src) => ({
            type: "img",
            props: { src, style: { width: sw, height: sh } },
          })),
        },
      } as unknown as Parameters<typeof satori>[0],
      { width: sheetW, height: sheetH, fonts: [] },
    );
    const sheet = new Resvg(svg).render().asPng();
    const file = join(OUT_DIR, `prancha-${style.id}.png`);
    writeFileSync(file, sheet);
    console.log(`✓ ${style.name}: ${file}`);
  }
}

main().catch((err: unknown) => {
  console.error("Falha:", err instanceof Error ? err.stack : err);
  process.exit(1);
});
