import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_VISION_MODEL,
  OllamaVisionJudge,
  resolveVisionModel,
} from "../ollama-vision-judge";

const input = { data: Buffer.from([1]), title: "T", summary: "S" };

describe("resolveVisionModel", () => {
  it("vazio → padrão; off → desligado; nome → o próprio", () => {
    expect(resolveVisionModel(undefined)).toBe(DEFAULT_VISION_MODEL);
    expect(resolveVisionModel("  ")).toBe(DEFAULT_VISION_MODEL);
    expect(resolveVisionModel("OFF")).toBeNull();
    expect(resolveVisionModel("none")).toBeNull();
    expect(resolveVisionModel("llava:7b")).toBe("llava:7b");
  });
});

describe("OllamaVisionJudge — disjuntor", () => {
  it("após 2 falhas seguidas para de chamar o Ollama", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const judge = new OllamaVisionJudge({ model: "m", fetchFn });
    for (let i = 0; i < 5; i++) expect(await judge.judge(input)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("um sucesso zera a contagem e devolve o parecer", async () => {
    const ok = new Response(
      JSON.stringify({
        response: '{"adequada": true, "motivo": "mostra o chip"}',
      }),
    );
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(ok)
      .mockResolvedValue(new Response("", { status: 500 }));
    const judge = new OllamaVisionJudge({ model: "m", fetchFn });
    expect(await judge.judge(input)).toBeNull();
    expect(await judge.judge(input)).toEqual({
      suitable: true,
      reason: "mostra o chip",
    });
    expect(await judge.judge(input)).toBeNull();
    expect(await judge.judge(input)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });
});
