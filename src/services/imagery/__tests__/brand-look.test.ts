import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import type { NewsItem } from "@/types";
import {
  applyBrandLook,
  listTextures,
  LOOK_MAX_SIDE,
  pickTexture,
} from "@/services/imagery/brand-look";
import type { ImageProbe } from "@/services/imagery/image-probe";
import { selectStockImage } from "@/services/imagery/stock-selector";

async function solid(width: number, height: number, g = 160): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 120, g, b: 90 } },
  })
    .jpeg()
    .toBuffer();
}

async function meanGreen(img: Buffer): Promise<number> {
  const { channels } = await sharp(img).stats();
  return channels[1]!.mean;
}

describe("applyBrandLook", () => {
  it("mantém a proporção, devolve JPEG e limita o lado maior", async () => {
    const out = await applyBrandLook(await solid(2400, 1200));
    expect(out).not.toBeNull();
    expect(out!.width).toBe(LOOK_MAX_SIDE);
    expect(out!.height).toBe(800);
    expect((await sharp(out!.data).metadata()).format).toBe("jpeg");
  });

  it("não amplia foto pequena", async () => {
    const out = await applyBrandLook(await solid(1000, 700));
    expect(out).toMatchObject({ width: 1000, height: 700 });
  });

  it("arquivo que não é imagem devolve null", async () => {
    expect(await applyBrandLook(Buffer.from("não sou imagem"))).toBeNull();
  });

  it("a textura de luz clareia a foto (screen) e a semente a repete igual", async () => {
    const photo = await solid(800, 500, 60);
    const texture = await sharp({
      create: {
        width: 400,
        height: 250,
        channels: 3,
        background: { r: 40, g: 40, b: 255 },
      },
    })
      .jpeg()
      .toBuffer();
    const without = await applyBrandLook(photo, { seed: 3 });
    const withTex = await applyBrandLook(photo, { texture, seed: 3 });
    expect(await meanGreen(withTex!.data)).toBeGreaterThan(
      await meanGreen(without!.data),
    );
    const again = await applyBrandLook(photo, { texture, seed: 3 });
    // O grão é aleatório, então compara a média (estável), não os bytes.
    expect(
      Math.abs(
        (await meanGreen(again!.data)) - (await meanGreen(withTex!.data)),
      ),
    ).toBeLessThan(2);
  });
});

describe("texturas", () => {
  let dir = "";
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = "";
  });

  it("pasta ausente ou vazia: sem textura (o visual funciona sem ela)", async () => {
    expect(await listTextures(join(tmpdir(), "nao-existe-xyz"))).toEqual([]);
    expect(await pickTexture(join(tmpdir(), "nao-existe-xyz"), 1)).toBeNull();
  });

  it("escolhe pela semente, só entre png/jpg", async () => {
    dir = await mkdtemp(join(tmpdir(), "tex-"));
    await writeFile(join(dir, "a.jpg"), await solid(10, 10, 10));
    await writeFile(join(dir, "b.png"), await solid(10, 10, 200));
    await writeFile(join(dir, "ignorar.txt"), "x");
    expect(await listTextures(dir)).toEqual(["a.jpg", "b.png"]);
    const first = await pickTexture(dir, 42);
    expect((await pickTexture(dir, 42))?.equals(first!)).toBe(true);
  });
});

const ITEM: NewsItem = {
  title: "Nvidia pausa chip",
  summary: "A empresa suspendeu a produção.",
  url: "https://x.com/a",
  canonicalUrl: "https://x.com/a",
  source: "Fonte",
  publishedAt: new Date("2026-12-01"),
};

describe("selectStockImage com treatment=brand", () => {
  it("aplica o visual da marca: arquivo final diferente da foto original", async () => {
    const original = await solid(1800, 1200, 200);
    const probe: ImageProbe = async () => ({
      ok: true,
      data: original,
      facts: {
        format: "jpeg",
        width: 1800,
        height: 1200,
        bytes: original.byteLength,
        animated: false,
      },
    });
    const sel = await selectStockImage(ITEM, {
      sources: [
        {
          id: "f",
          search: async () => [
            {
              id: "a",
              url: "https://cdn.test/a.jpg",
              pageUrl: "https://b/a",
              width: 1800,
              height: 1200,
              alt: "foto a",
              author: "X",
              provider: "Banco",
              license: "CC0",
            },
          ],
        },
      ],
      queries: async () => ["computer chip"],
      supportCount: 0,
      probe,
      treatment: "brand",
    });
    expect(sel.chosen?.width).toBe(LOOK_MAX_SIDE);
    expect(sel.chosen?.credit).toBe("Foto: X / Banco (CC0)");
    // Verde da original = 200; com índigo/vinheta/degradê tem que ficar mais escuro.
    const { readGenerated } =
      await import("@/services/imagery/generated-store");
    const file = sel.chosen!.url.split("/").pop()!;
    const saved = await readGenerated(file);
    expect(await meanGreen(saved!)).toBeLessThan(await meanGreen(original));
  });
});
