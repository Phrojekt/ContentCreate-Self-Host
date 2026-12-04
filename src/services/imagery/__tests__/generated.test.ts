import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import type { NewsItem } from "@/types";
import {
  ComfyUiGenerator,
  fillWorkflow,
  firstOutputImage,
  type ImageGenerator,
} from "../comfyui-generator";
import {
  parseConcepts,
  composeImagePrompt,
  GENERATED_SAFETY,
} from "../image-prompt";
import {
  generatedFileOf,
  isGeneratedUrl,
  readGenerated,
} from "../generated-store";
import { selectGeneratedImage } from "../generated-selector";

const item: NewsItem = {
  title: "Nvidia pausa chip para a China",
  summary: "Resumo",
  url: "https://x.com/a",
  canonicalUrl: "https://x.com/a",
  source: "X",
  publishedAt: new Date(),
};

describe("fillWorkflow", () => {
  it("troca marcadores com tipo certo, sem mutar o original", () => {
    const wf = {
      a: {
        inputs: {
          text: "foto de {{PROMPT}}!",
          w: "{{WIDTH}}",
          seed: "{{SEED}}",
          link: ["1", 0],
        },
      },
    };
    const out = fillWorkflow(wf, {
      prompt: "gato",
      width: 512,
      height: 256,
      seed: 7,
    }) as typeof wf;
    expect(out.a.inputs).toEqual({
      text: "foto de gato!",
      w: 512,
      seed: 7,
      link: ["1", 0],
    });
    expect(wf.a.inputs.w).toBe("{{WIDTH}}");
  });
});

describe("firstOutputImage", () => {
  it("acha a imagem de saída ou null enquanto não terminou", () => {
    expect(firstOutputImage(undefined)).toBeNull();
    expect(firstOutputImage({ outputs: {} })).toBeNull();
    expect(
      firstOutputImage({
        outputs: { "7": { images: [{ filename: "a.png" }] } },
      }),
    ).toEqual({ filename: "a.png" });
  });
});

describe("ComfyUiGenerator", () => {
  it("enfileira, espera o histórico e baixa a imagem", async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#123" },
    })
      .png()
      .toBuffer();
    let polls = 0;
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith("/prompt"))
        return new Response(JSON.stringify({ prompt_id: "p1" }));
      if (u.includes("/history/p1")) {
        polls++;
        return new Response(
          JSON.stringify(
            polls < 2
              ? {}
              : {
                  p1: {
                    outputs: {
                      "7": {
                        images: [
                          { filename: "o.png", subfolder: "", type: "output" },
                        ],
                      },
                    },
                  },
                },
          ),
        );
      }
      return new Response(new Uint8Array(png));
    }) as unknown as typeof fetch;
    const gen = new ComfyUiGenerator({
      baseUrl: "http://c",
      workflow: { n: { t: "{{PROMPT}}" } },
      pollMs: 1,
      fetchFn,
    });
    const out = await gen.generate({ prompt: "x", width: 8, height: 8 });
    expect(out?.byteLength).toBe(png.byteLength);
  });

  it("falha vira null e o disjuntor para após 2 erros", async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValue(new Error("down")) as unknown as typeof fetch;
    const gen = new ComfyUiGenerator({
      baseUrl: "http://c",
      workflow: {},
      pollMs: 1,
      fetchFn,
    });
    for (let i = 0; i < 4; i++)
      expect(
        await gen.generate({ prompt: "x", width: 8, height: 8 }),
      ).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("prompts e armazenamento", () => {
  it("todo prompt leva as restrições de segurança", () => {
    expect(composeImagePrompt("a glowing chip.", "cover")).toContain(
      GENERATED_SAFETY,
    );
    expect(composeImagePrompt("x", "support", 1)).toContain(
      "wide abstract pattern",
    );
  });

  it("parseConcepts limpa numeração e descarta linhas inúteis", () => {
    expect(
      parseConcepts(
        '1. A glowing chip above translucent gears\n- ok\n\n"A tangle of cables forming a brain"',
        3,
      ),
    ).toEqual([
      "A glowing chip above translucent gears",
      "A tangle of cables forming a brain",
    ]);
  });

  it("só aceita nomes de arquivo gerados válidos (sem path traversal)", async () => {
    expect(isGeneratedUrl("/api/generated/0123456789abcdef.jpg")).toBe(true);
    expect(generatedFileOf("/api/generated/../../.env")).toBeNull();
    expect(await readGenerated("../../.env")).toBeNull();
  });
});

describe("selectGeneratedImage", () => {
  const png = sharp({
    create: { width: 16, height: 16, channels: 3, background: "#456" },
  })
    .png()
    .toBuffer();

  it("gera capa + apoio e devolve ImageSelection", async () => {
    const generator: ImageGenerator = {
      id: "fake",
      generate: async () => await png,
    };
    const sel = await selectGeneratedImage(item, {
      generator,
      concepts: async () => [
        "concept a long enough",
        "concept b long enough",
        "concept c long enough",
      ],
      supportCount: 2,
    });
    expect(sel.chosen?.origin).toBe("generated");
    expect(sel.chosen && isGeneratedUrl(sel.chosen.url)).toBe(true);
    expect(sel.gallery).toHaveLength(2);
  });

  it("sem gerador no ar → capa sem imagem (nunca cai para foto de terceiros)", async () => {
    const generator: ImageGenerator = {
      id: "fake",
      generate: async () => null,
    };
    const sel = await selectGeneratedImage(item, {
      generator,
      concepts: async () => ["x"],
      supportCount: 2,
    });
    expect(sel.chosen).toBeNull();
    expect(sel.gallery).toEqual([]);
  });
});

describe("inspeção e filtro de conceitos (DEC-042)", () => {
  it("conceito com bandeira/texto/país é descartado", async () => {
    const { conceptIsSafe } = await import("../image-prompt");
    expect(conceptIsSafe("a glowing chip above translucent gears")).toBe(true);
    expect(conceptIsSafe("a Chinese flag behind a chip")).toBe(false);
    expect(conceptIsSafe("a sign saying pause on a door")).toBe(false);
  });

  it("parseInspection lê o JSON do modelo", async () => {
    const { parseInspection } = await import("../ollama-vision-judge");
    expect(
      parseInspection('{"problema": true, "motivo": "flag visible"}'),
    ).toEqual({ problem: true, reason: "flag visible" });
    expect(parseInspection("lixo")).toBeNull();
  });

  it("imagem reprovada na inspeção é refeita; reprovada duas vezes → sem imagem", async () => {
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: "#789" },
    })
      .png()
      .toBuffer();
    let n = 0;
    const generator: ImageGenerator = {
      id: "fake",
      generate: async () => {
        n++;
        return await sharp({
          create: {
            width: 16,
            height: 16,
            channels: 3,
            background: { r: n * 40, g: 90, b: 120 },
          },
        })
          .png()
          .toBuffer();
      },
    };
    void png;
    const once = vi
      .fn()
      .mockResolvedValueOnce({ problem: true, reason: "text" })
      .mockResolvedValue({ problem: false, reason: "" });
    const ok = await selectGeneratedImage(item, {
      generator,
      concepts: async () => ["abstract chip concept ok"],
      supportCount: 0,
      inspector: { inspect: once },
    });
    expect(ok.chosen).not.toBeNull();
    expect(once).toHaveBeenCalledTimes(2);

    const always = {
      inspect: vi.fn().mockResolvedValue({ problem: true, reason: "flag" }),
    };
    const bad = await selectGeneratedImage(item, {
      generator,
      concepts: async () => ["abstract chip concept ok"],
      supportCount: 0,
      inspector: always,
    });
    expect(bad.chosen).toBeNull();
    expect(always.inspect).toHaveBeenCalledTimes(2);
  });
});
