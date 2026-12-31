import {
  DEFAULT_BRAND_ID,
  newBrandSettings,
  type BrandCreate,
  type BrandSummary,
} from "@/lib/brand";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { SOCIAL_NETWORKS } from "@/lib/settings-schema";
import { settingsFromRow } from "@/services/settings/settings-store";

/** Marcas (da mais antiga para a mais nova), com a fila de cada uma. */
export async function listBrands(): Promise<BrandSummary[]> {
  const [rows, pending] = await Promise.all([
    prisma.brand.findMany({
      include: { settings: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.draft.groupBy({
      by: ["brandId"],
      where: { status: "PENDING" },
      _count: { _all: true },
    }),
  ]);
  const pendingOf = new Map(pending.map((p) => [p.brandId, p._count._all]));
  return rows.map((r) => {
    const { profile } = settingsFromRow(r.id, r.settings?.data ?? null);
    return {
      id: r.id,
      name: profile.brandName,
      handle: profile.handle,
      networkLabel: SOCIAL_NETWORKS[profile.network],
      archived: r.archivedAt !== null,
      pending: pendingOf.get(r.id) ?? 0,
    };
  });
}

/** Ids das marcas em uso, da mais antiga para a mais nova. */
export async function listActiveBrandIds(): Promise<string[]> {
  const rows = await prisma.brand.findMany({
    where: { archivedAt: null },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => r.id);
}

/** Cria a marca já configurada. Devolve o id. */
export async function createBrand(input: BrandCreate): Promise<string> {
  const { id } = await prisma.brand.create({
    data: {
      settings: { create: { data: JSON.stringify(newBrandSettings(input)) } },
    },
    select: { id: true },
  });
  return id;
}

/**
 * Arquiva ou traz de volta. Arquivada, a marca sai da troca e da agenda, mas
 * nada dela é apagado. Sempre sobra ao menos uma em uso.
 */
export async function setBrandArchived(
  id: string,
  archived: boolean,
): Promise<void> {
  const active = await listActiveBrandIds();
  if (archived && active.length === 1 && active[0] === id) {
    throw new AppError(
      "Esta é a única marca em uso. Crie ou reative outra antes de arquivar.",
      409,
      "LAST_BRAND",
    );
  }
  const { count } = await prisma.brand.updateMany({
    where: { id },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (count === 0) throw brandNotFound();
}

/** Confere que a marca existe e está em uso. */
export async function assertActiveBrand(id: string): Promise<void> {
  if (!(await listActiveBrandIds()).includes(id)) throw brandNotFound();
}

const brandNotFound = () =>
  new AppError(
    "Esta marca não existe mais ou foi arquivada. Recarregue a página.",
    404,
    "BRAND_NOT_FOUND",
  );

/** Marca a mostrar: a pedida, se em uso; senão a de fábrica; senão a primeira. */
export async function resolveBrandId(wanted?: string | null): Promise<string> {
  const active = await listActiveBrandIds();
  if (wanted && active.includes(wanted)) return wanted;
  if (active.includes(DEFAULT_BRAND_ID)) return DEFAULT_BRAND_ID;
  return active[0] ?? DEFAULT_BRAND_ID;
}
