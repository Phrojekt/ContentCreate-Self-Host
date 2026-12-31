import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/brands/current-brand", () => ({
  requestBrandId: async () => "marca-b",
}));
vi.mock("@/services/settings/settings-store", async () => {
  const { defaultSettings } = await vi.importActual<
    typeof import("@/lib/settings-schema")
  >("@/lib/settings-schema");
  return { getEffectiveSettings: async () => defaultSettings() };
});

vi.mock("@/services/memory", () => ({
  listMemoryEntries: vi.fn(),
  createMemoryEntry: vi.fn(),
  updateMemoryEntry: vi.fn(),
  deleteMemoryEntry: vi.fn(),
  setFactoryActive: vi.fn(),
  restoreFactoryMemory: vi.fn(),
  indexMemoryInBackground: vi.fn(),
}));
vi.mock("@/services/publishing", () => ({
  buildRendererFromSettings: vi.fn(),
  resolveFormat: () => "portrait",
}));

import { GET as brandGET } from "@/app/api/brand/sample/route";
import {
  DELETE as memoryDELETE,
  PATCH as memoryPATCH,
} from "@/app/api/memory/[id]/route";
import { POST as factoryPOST } from "@/app/api/memory/factory/route";
import { GET as memoryGET, POST as memoryPOST } from "@/app/api/memory/route";
import { buildRendererFromSettings } from "@/services/publishing";
import { AppError } from "@/lib/errors";
import {
  createMemoryEntry,
  deleteMemoryEntry,
  indexMemoryInBackground,
  listMemoryEntries,
  restoreFactoryMemory,
  setFactoryActive,
  updateMemoryEntry,
} from "@/services/memory";

const patch = (body: unknown) =>
  new Request("http://x", { method: "PATCH", body: JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/memory", () => {
  beforeEach(() => vi.resetAllMocks());

  it("repassa filtros validados", async () => {
    vi.mocked(listMemoryEntries).mockResolvedValue([]);
    const res = await memoryGET(
      new Request(
        "http://x/api/memory?source=FEEDBACK_REJECTED&active=false&limit=5",
      ),
    );
    expect(res.status).toBe(200);
    expect(listMemoryEntries).toHaveBeenCalledWith("marca-b", {
      source: "FEEDBACK_REJECTED",
      active: false,
      limit: 5,
    });
  });

  it("filtro inválido → 400", async () => {
    const res = await memoryGET(new Request("http://x/api/memory?source=HACK"));
    expect(res.status).toBe(400);
  });
});

const post = (body: unknown) =>
  new Request("http://x", { method: "POST", body: JSON.stringify(body) });

describe("Memória editável (DEC-047)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("POST cria com os padrões e indexa em segundo plano", async () => {
    vi.mocked(createMemoryEntry).mockResolvedValue("user:1");
    const res = await memoryPOST(
      post({ kind: "PROCEDURAL", content: "  Nunca use gíria no título.  " }),
    );
    expect(res.status).toBe(201);
    expect(createMemoryEntry).toHaveBeenCalledWith("marca-b", {
      kind: "PROCEDURAL",
      content: "Nunca use gíria no título.",
      category: null,
      pinned: false,
    });
    expect(indexMemoryInBackground).toHaveBeenCalledOnce();
  });

  it("POST recusa texto curto e categoria malformada", async () => {
    for (const body of [
      { kind: "PROCEDURAL", content: "curto" },
      { kind: "PROCEDURAL", content: "texto suficiente", category: "../x" },
    ]) {
      expect((await memoryPOST(post(body))).status).toBe(400);
    }
    expect(createMemoryEntry).not.toHaveBeenCalled();
  });

  it("PATCH só reindexa quando o texto mudou", async () => {
    vi.mocked(updateMemoryEntry).mockResolvedValue({ contentChanged: false });
    expect(
      (await memoryPATCH(patch({ active: false }), ctx("manual:r1"))).status,
    ).toBe(200);
    expect(updateMemoryEntry).toHaveBeenCalledWith("manual:r1", {
      active: false,
    });
    expect(indexMemoryInBackground).not.toHaveBeenCalled();

    vi.mocked(updateMemoryEntry).mockResolvedValue({ contentChanged: true });
    await memoryPATCH(patch({ content: "Um texto novo." }), ctx("manual:r1"));
    expect(indexMemoryInBackground).toHaveBeenCalledOnce();
  });

  it("PATCH vazio ou inválido → 400; DELETE inexistente → 404", async () => {
    expect((await memoryPATCH(patch({}), ctx("x"))).status).toBe(400);
    expect((await memoryPATCH(patch({ active: "sim" }), ctx("x"))).status).toBe(
      400,
    );
    vi.mocked(deleteMemoryEntry).mockRejectedValue(new AppError("não", 404));
    expect((await memoryDELETE(post({}), ctx("x"))).status).toBe(404);
  });

  it("fábrica: desliga por tipo e restaura", async () => {
    vi.mocked(setFactoryActive).mockResolvedValue(2);
    await factoryPOST(post({ action: "disable", kind: "EPISODIC" }));
    expect(setFactoryActive).toHaveBeenCalledWith("marca-b", false, "EPISODIC");
    await factoryPOST(post({ action: "restore" }));
    expect(restoreFactoryMemory).toHaveBeenCalledExactlyOnceWith("marca-b");
    expect((await factoryPOST(post({ action: "apagar" }))).status).toBe(400);
  });
});

describe("GET /api/brand/sample", () => {
  beforeEach(() => vi.resetAllMocks());

  it("renderiza a capa de demonstração com a variante pedida", async () => {
    const render = vi.fn().mockResolvedValue({
      buffer: Buffer.from([1]),
      width: 1080,
      height: 1350,
      format: "portrait",
    });
    vi.mocked(buildRendererFromSettings).mockReturnValue({ id: "f", render });
    const res = await brandGET(new Request("http://x?variant=data"));
    expect(res.status).toBe(200);
    expect(render.mock.calls[0]![0].variant).toBe("data");
    expect(render.mock.calls[0]![1]).toEqual({ format: "portrait" });
  });

  it("id malformado → 400 (categoria desconhecida cai na padrão no renderer)", async () => {
    const res = await brandGET(new Request("http://x?variant=../neon"));
    expect(res.status).toBe(400);
  });
});
