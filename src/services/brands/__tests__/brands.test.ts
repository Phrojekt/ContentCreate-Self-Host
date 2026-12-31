import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    brand: { findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
    draft: { groupBy: vi.fn() },
  },
}));

import {
  baseSettingsOf,
  brandCreateSchema,
  brandInitials,
  newBrandSettings,
} from "@/lib/brand";
import { prisma } from "@/lib/prisma";
import { defaultSettings, settingsSchema } from "@/lib/settings-schema";
import {
  createBrand,
  listBrands,
  resolveBrandId,
  setBrandArchived,
} from "@/services/brands/brand-store";
import { requestBrandId } from "@/services/brands/current-brand";

const db = vi.mocked(prisma.brand);
const active = (...ids: string[]) =>
  db.findMany.mockResolvedValue(ids.map((id) => ({ id })) as never);

const input = brandCreateSchema.parse({
  brandName: "Bolso Leve",
  handle: "bolso.leve",
  network: "instagram",
  niche: "Finanças pessoais para quem está começando",
  keywords: ["renda fixa", "Renda Fixa", "orçamento"],
});

beforeEach(() => vi.resetAllMocks());

describe("newBrandSettings (DEC-048)", () => {
  it("não herda nada do nicho de config/", () => {
    const s = newBrandSettings(input);
    const factory = defaultSettings();
    expect(settingsSchema.safeParse(s).success).toBe(true);
    expect(s.profile.handle).toBe("@bolso.leve");
    expect(s.keywords).toEqual({
      required: ["renda fixa", "orçamento"],
      blocked: [],
    });
    expect([s.feeds, s.instagramAccounts, s.newsApiQueries]).toEqual([
      [],
      [],
      [],
    ]);
    expect(s.categories.rules).toEqual([]);
    expect(s.imagery).not.toEqual(factory.imagery);
    expect(s.profile.audience).not.toBe(factory.profile.audience);
    expect(s.colors).toEqual(factory.colors);
  });

  it("o padrão de outra marca nunca é o de config/", () => {
    expect(baseSettingsOf("default")).toEqual(defaultSettings());
    expect(baseSettingsOf("b1").feeds).toEqual([]);
  });

  it("iniciais do selo", () => {
    expect(brandInitials("IA & Dados")).toBe("ID");
    expect(brandInitials("Época")).toBe("É");
  });
});

describe("brand-store", () => {
  it("lista com nome salvo e pendentes de cada marca", async () => {
    db.findMany.mockResolvedValue([
      { id: "default", archivedAt: null, settings: null },
      {
        id: "b1",
        archivedAt: new Date(),
        settings: { data: JSON.stringify(newBrandSettings(input)) },
      },
    ] as never);
    vi.mocked(prisma.draft.groupBy).mockResolvedValue([
      { brandId: "b1", _count: { _all: 3 } },
    ] as never);
    expect(await listBrands()).toMatchObject([
      { id: "default", archived: false, pending: 0 },
      { id: "b1", name: "Bolso Leve", archived: true, pending: 3 },
    ]);
  });

  it("cria já com a configuração", async () => {
    db.create.mockResolvedValue({ id: "b1" } as never);
    expect(await createBrand(input)).toBe("b1");
    expect(JSON.stringify(db.create.mock.calls[0]![0])).toContain("Bolso Leve");
  });

  it("não arquiva a última em uso; arquiva quando sobra outra", async () => {
    active("b1");
    await expect(setBrandArchived("b1", true)).rejects.toMatchObject({
      code: "LAST_BRAND",
    });
    expect(db.updateMany).not.toHaveBeenCalled();
    active("default", "b1");
    db.updateMany.mockResolvedValue({ count: 1 });
    await setBrandArchived("b1", true);
    expect(db.updateMany).toHaveBeenCalledOnce();
  });

  it("marca desconhecida ou arquivada cai na de fábrica, ou na primeira", async () => {
    active("default", "b1");
    expect(await resolveBrandId("b1")).toBe("b1");
    expect(await resolveBrandId("sumiu")).toBe("default");
    active("b1");
    expect(await resolveBrandId("default")).toBe("b1");
  });
});

describe("requestBrandId", () => {
  const req = (headers: Record<string, string>) =>
    requestBrandId(new Request("http://x", { headers }));

  it("a marca da tela vence o cookie (duas abas, duas marcas)", async () => {
    active("default", "b1");
    expect(await req({ cookie: "a=1; cc_brand=b1" })).toBe("b1");
    expect(await req({ cookie: "cc_brand=b1", "x-brand-id": "default" })).toBe(
      "default",
    );
  });

  it("tela de marca arquivada → 404, sem cair em outra", async () => {
    active("default");
    await expect(req({ "x-brand-id": "b1" })).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
