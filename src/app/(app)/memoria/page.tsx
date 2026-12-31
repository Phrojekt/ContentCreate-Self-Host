import { MemoryBoard, type MemoryCard } from "@/components/memory/memory-board";
import { allCategories } from "@/lib/categories";
import { DEFAULT_BRAND_ID } from "@/lib/brand";
import { formatDateTime } from "@/lib/format";
import { logger } from "@/lib/logger";
import { currentBrandId } from "@/services/brands/current-brand";
import { listMemoryEntries, syncFactoryMemory } from "@/services/memory";
import { getEffectiveSettings } from "@/services/settings/settings-store";
import { getDraftStatuses } from "@/services/storage/draft-store";

export const dynamic = "force-dynamic";

export default async function MemoriaPage() {
  const brandId = await currentBrandId();
  // Instalação nova: as regras de fábrica aparecem antes da 1ª rodada.
  try {
    await syncFactoryMemory(brandId);
  } catch (err) {
    logger.warn({ err }, "Sync das regras de fábrica falhou (fail-safe)");
  }
  const [entries, settings] = await Promise.all([
    listMemoryEntries(brandId, { limit: 500 }),
    getEffectiveSettings(brandId),
  ]);
  const draftIds = [
    ...new Set(entries.map((e) => e.draftId).filter((x): x is string => !!x)),
  ];
  const statuses = new Map(
    (draftIds.length > 0 ? await getDraftStatuses(draftIds) : []).map((d) => [
      d.id,
      d.status,
    ]),
  );
  // Link para onde o rascunho de origem está hoje (se ainda existir).
  const hrefFor = (id: string | null): string | null => {
    const st = id ? statuses.get(id) : undefined;
    if (!id || !st) return null;
    if (st === "PENDING") return `/revisao?id=${id}`;
    if (st === "APPROVED") return `/revisao?tab=aprovados&id=${id}`;
    if (st === "REJECTED") return "/descartados";
    return "/agenda";
  };

  const cards: MemoryCard[] = entries.map((e) => ({
    id: e.id,
    kind: e.kind,
    source: e.source,
    content: e.content,
    category: e.category,
    active: e.active,
    pinned: e.pinned,
    edited: e.editedAt !== null,
    indexed: e.indexed,
    useCount: e.useCount,
    lastUsed: e.lastUsedAt ? formatDateTime(new Date(e.lastUsedAt)) : null,
    when: formatDateTime(new Date(e.createdAt)),
    draftHref: hrefFor(e.draftId),
  }));

  return (
    <MemoryBoard
      cards={cards}
      categories={allCategories(settings.categories).map((c) => ({
        id: c.id,
        label: c.label,
      }))}
      policy={settings.memory}
      hasFactoryExamples={brandId === DEFAULT_BRAND_ID}
    />
  );
}
