// Gera a biblioteca de texturas de luz do visual da marca (DEC-044) com o
// ComfyUI/FLUX local: fundos escuros com luzes abstratas (sem texto, sem gente)
// que a esteira mistura em "screen" sobre as fotos de banco.
//
//   npx tsx scripts/make-textures.ts        # gera 12 (ComfyUI no ar)
//   npx tsx scripts/make-textures.ts 20     # gera 20
//
// Cada textura leva ~12 s. As antigas são mantidas; os arquivos são novos.

import "dotenv/config";

const SCENES = [
  "long exposure light trails sweeping across a dark navy void",
  "soft out-of-focus bokeh orbs of light floating in deep blue darkness",
  "diagonal beams of soft light cutting through dark blue haze",
  "glowing neon lines curving through a dark midnight background",
  "smooth luminous waves of light drifting over a dark gradient",
  "scattered glowing particles and light dust in a dark blue space",
];
const PALETTES = [
  "electric indigo and magenta glow",
  "cyan and violet glow",
  "indigo and teal glow",
  "soft pink and blue glow",
];

async function main() {
  const count = Math.max(1, Number(process.argv[2] ?? 12) || 12);
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { createHash } = await import("node:crypto");
  const sharp = (await import("sharp")).default;
  const { buildImageGenerator } =
    await import("../src/services/imagery/index.js");
  const { texturesDir } = await import("../src/services/imagery/brand-look.js");

  const generator = buildImageGenerator();
  if (!generator) throw new Error("Workflow do ComfyUI ilegível.");
  const dir = texturesDir();
  await mkdir(dir, { recursive: true });

  let made = 0;
  for (let i = 0; i < count; i++) {
    const scene = SCENES[i % SCENES.length]!;
    const palette =
      PALETTES[Math.floor(i / SCENES.length + i) % PALETTES.length]!;
    const prompt = `${scene}, ${palette}, smooth soft gradients, cinematic, minimal`;
    const png = await generator.generate({ prompt, width: 1216, height: 832 });
    if (!png) {
      console.warn(`[${i + 1}/${count}] falhou — o ComfyUI está no ar?`);
      continue;
    }
    const jpeg = await sharp(png).jpeg({ quality: 92 }).toBuffer();
    const name = `tex-${createHash("sha256").update(jpeg).digest("hex").slice(0, 10)}.jpg`;
    await writeFile(join(dir, name), jpeg);
    made++;
    console.log(`[${i + 1}/${count}] ${name} — ${scene}, ${palette}`);
  }
  console.log(`\n${made} textura(s) em ${dir}`);
}

main().catch((err: unknown) => {
  console.error("Falhou:", err instanceof Error ? err.message : err);
  process.exit(1);
});
