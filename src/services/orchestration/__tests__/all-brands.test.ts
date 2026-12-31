import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/brands/brand-store", () => ({
  listActiveBrandIds: vi.fn(),
}));
vi.mock("@/services/settings/settings-store", () => ({
  getEffectiveSettings: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { defaultSettings, type AppSettingsData } from "@/lib/settings-schema";
import { listActiveBrandIds } from "@/services/brands/brand-store";
import { runPipelineForAllBrands } from "@/services/orchestration";
import { formatRunReport } from "@/services/orchestration/orchestrator";
import { getEffectiveSettings } from "@/services/settings/settings-store";

describe("runPipelineForAllBrands (DEC-048)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("pula marca sem fontes e segue quando uma falha", async () => {
    vi.mocked(listActiveBrandIds).mockResolvedValue(["quebrada", "vazia"]);
    vi.mocked(getEffectiveSettings).mockImplementation(
      async (id): Promise<AppSettingsData> => {
        if (id === "quebrada") throw new Error("db");
        return {
          ...defaultSettings(),
          feeds: [],
          instagramAccounts: [],
          newsApiQueries: [],
        };
      },
    );
    expect(await runPipelineForAllBrands("SCHEDULED")).toEqual([
      { brandId: "quebrada" },
    ]);
    expect(getEffectiveSettings).toHaveBeenCalledWith("vazia");
  });

  it("o aviso diz de qual marca é a rodada", () => {
    const outcome = { ok: false, error: "x", durationMs: 1 } as Parameters<
      typeof formatRunReport
    >[0];
    expect(formatRunReport(outcome, "Bolso Leve").title).toContain(
      "Bolso Leve",
    );
  });
});
