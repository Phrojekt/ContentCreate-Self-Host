import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { uploadDraftImage } from "@/services/imagery/draft-image";
import { processUpload } from "@/services/imagery/upload-image";
import type { PostImageChoice } from "@/types";

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#336699" } });
const save = vi.fn(async () => "0123456789abcdef.jpg");

describe("processUpload (DEC-047)", () => {
  it("reduz, regrava em JPEG e descarta os metadados", async () => {
    const input = await photo(3000, 2000)
      .withExif({ IFD0: { Copyright: "segredo" } })
      .jpeg()
      .toBuffer();
    let saved: Buffer = Buffer.alloc(0);
    const image = await processUpload(input, async (b) => {
      saved = b;
      return "0123456789abcdef.jpg";
    });
    expect(image).toMatchObject({
      origin: "upload",
      format: "jpeg",
      width: 1600,
      height: 1067,
      url: "/api/generated/0123456789abcdef.jpg",
    });
    expect((await sharp(saved).metadata()).exif).toBeUndefined();
  });

  it("aceita PNG e WebP", async () => {
    for (const buf of [
      await photo(800, 800).png().toBuffer(),
      await photo(800, 800).webp().toBuffer(),
    ]) {
      expect((await processUpload(buf, save)).format).toBe("jpeg");
    }
  });

  it("recusa SVG, corrompida, pequena e comprida demais", async () => {
    save.mockClear();
    const jpeg = await photo(800, 800).jpeg().toBuffer();
    for (const buf of [
      Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
      jpeg.subarray(0, 40),
      await photo(300, 200).jpeg().toBuffer(),
      await photo(3000, 400).jpeg().toBuffer(),
    ]) {
      await expect(processUpload(buf, save)).rejects.toMatchObject({
        statusCode: 422,
      });
    }
    expect(save).not.toHaveBeenCalled();
  });
});

describe("uploadDraftImage", () => {
  const image = (id: string): PostImageChoice => ({
    url: `/api/generated/${id.repeat(16)}.jpg`,
    origin: "upload",
    format: "jpeg",
    width: 1200,
    height: 800,
    bytes: 1,
    score: 100,
    relevance: 1,
  });
  const deps = (status: string, chosen: PostImageChoice | null) => ({
    load: vi.fn(async () => ({
      brandId: "default",
      status,
      newsItemId: "n1",
      url: "https://x.example/a",
      title: "T",
      summary: "S",
      source: "F",
      publishedAt: new Date(),
      imageUrl: chosen?.url ?? "https://portal.example/foto.jpg",
      imageMeta: JSON.stringify({ chosen, gallery: [] }),
    })),
    save: vi.fn(async (_id: string, _url: string | null, _meta: unknown) => {
      void _id;
      void _url;
      void _meta;
    }),
  });

  it("vira a capa, guarda a anterior e fica marcada como escolha humana", async () => {
    const d = deps("PENDING", image("a"));
    await uploadDraftImage("d1", new Uint8Array(), d, "cover", async () =>
      image("b"),
    );
    expect(d.save).toHaveBeenCalledWith(
      "n1",
      image("b").url,
      expect.objectContaining({ manual: true, gallery: [image("a")] }),
    );
  });

  it("na galeria não troca a capa própria; o mesmo arquivo não duplica", async () => {
    const d = deps("PENDING", image("a"));
    await uploadDraftImage("d1", new Uint8Array(), d, "gallery", async () =>
      image("b"),
    );
    expect(d.save.mock.calls[0]![1]).toBe(image("a").url);
    const again = deps("PENDING", image("a"));
    await uploadDraftImage("d1", new Uint8Array(), again, "gallery", async () =>
      image("a"),
    );
    expect(again.save).not.toHaveBeenCalled();
  });

  it("rascunho já decidido não processa nada", async () => {
    const process = vi.fn();
    await expect(
      uploadDraftImage(
        "d1",
        new Uint8Array(),
        deps("APPROVED", null),
        "cover",
        process,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(process).not.toHaveBeenCalled();
  });
});
