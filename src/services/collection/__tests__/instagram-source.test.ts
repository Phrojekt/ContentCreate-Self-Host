import { describe, expect, it, vi } from "vitest";

import {
  InstagramSource,
  sanitizeSocialText,
  titleFromCaption,
} from "@/services/collection/instagram-source";

const CAPTION =
  "A Anthropic anunciou hoje um novo modelo focado em empresas, com janela de contexto maior e preço menor por token. " +
  "Segundo a empresa, o lançamento chega primeiro a clientes corporativos. Parabéns @joao.silva pela cobertura! " +
  "Contato: imprensa@empresa.com ou (11) 98765-4321. Link na bio https://x.co/abc\n\n#ia #tecnologia #negocios";

function graphResponse(media: unknown[]) {
  return new Response(
    JSON.stringify({
      business_discovery: { username: "veiculo", media: { data: media } },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("sanitizeSocialText — privacidade antes de qualquer uso", () => {
  const clean = sanitizeSocialText(CAPTION, "veiculo");

  it("remove @menções a terceiros, e-mail, telefone, link e bloco de hashtags", () => {
    expect(clean).not.toMatch(/joao/);
    expect(clean).not.toMatch(/@empresa|imprensa/);
    expect(clean).not.toMatch(/98765/);
    expect(clean).not.toMatch(/https?:/);
    expect(clean).not.toMatch(/#/);
    expect(clean).toContain("um perfil");
  });

  it("mantém a @ da própria conta (fonte creditada) e números da notícia", () => {
    expect(
      sanitizeSocialText("Siga @veiculo: receita de 12345678 reais", "veiculo"),
    ).toBe("Siga @veiculo: receita de 12345678 reais");
  });

  it("título = primeira frase", () => {
    expect(titleFromCaption(clean)).toMatch(/^A Anthropic anunciou hoje/);
  });
});

describe("InstagramSource — API oficial (Business Discovery)", () => {
  it("pede só campos mínimos, token no cabeçalho, e normaliza sem imagem", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      graphResponse([
        {
          caption: CAPTION,
          permalink: "https://www.instagram.com/p/ABC123/?utm_source=ig",
          timestamp: "2026-12-02T12:00:00+0000",
          media_type: "IMAGE",
        },
        {
          caption: "curta demais",
          permalink: "https://www.instagram.com/p/X/",
        },
      ]),
    );
    const source = new InstagramSource([{ id: "v", handle: "@veiculo" }], {
      accessToken: "TOKEN",
      businessAccountId: "1789",
      fetchFn,
    });

    const items = await source.collect();

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).not.toContain("TOKEN");
    expect(decodeURIComponent(String(url))).toContain(
      "business_discovery.username(veiculo){username,media.limit(12){caption,permalink,timestamp,media_type}}",
    );
    expect(decodeURIComponent(String(url))).not.toMatch(
      /comments|followers|media_url|like_count/,
    );
    expect(init.headers.Authorization).toBe("Bearer TOKEN");

    expect(items).toHaveLength(1);
    expect(items[0]!.source).toBe("Instagram @veiculo");
    expect(items[0]!.imageUrl).toBeUndefined();
    expect(items[0]!.summary).not.toMatch(/joao/);
    expect(items[0]!.publishedAt.toISOString()).toBe(
      "2026-12-02T12:00:00.000Z",
    );
  });

  it("handle inválido ou erro da API isola a conta sem derrubar as outras", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: "not a business account" } }),
          {
            status: 400,
          },
        ),
      )
      .mockResolvedValueOnce(
        graphResponse([
          { caption: CAPTION, permalink: "https://www.instagram.com/p/OK/" },
        ]),
      );
    const onAccountError = vi.fn();
    const source = new InstagramSource(
      [
        { id: "bad", handle: "nao/valido" },
        { id: "pessoal", handle: "pessoa" },
        { id: "ok", handle: "veiculo" },
      ],
      { accessToken: "T", businessAccountId: "1", fetchFn, onAccountError },
    );
    const items = await source.collect();
    expect(onAccountError).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(1);
  });
});
