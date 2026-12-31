import { AppShell } from "@/components/shell/sidebar";
import { listBrands } from "@/services/brands/brand-store";
import { currentBrandId } from "@/services/brands/current-brand";
import { countDraftsByStatus } from "@/services/storage/draft-store";

// Contagens da navegação mudam a cada ação/rodada — sempre do banco.
export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brandId = await currentBrandId();
  const [counts, brands] = await Promise.all([
    countDraftsByStatus(brandId),
    listBrands(),
  ]);
  return (
    <AppShell
      brandId={brandId}
      brands={brands.filter((b) => !b.archived)}
      counts={{
        pending: counts.PENDING,
        approved: counts.APPROVED,
        rejected: counts.REJECTED,
      }}
    >
      {children}
    </AppShell>
  );
}
