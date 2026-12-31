import { BrandSwitcher } from "@/components/brands/brand-switcher";
import { BrandTab } from "@/components/brands/brand-tab";
import type { BrandSummary } from "@/lib/brand";

import { BottomNav, SidebarNav, type NavCounts } from "./nav-links";

/**
 * Rotas com tela implementada. Itens de navegação de telas que ainda não
 * existem ficam ocultos até a fase que as cria (UI-01).
 */
export const ENABLED_ROUTES = [
  "/",
  "/revisao",
  "/agenda",
  "/descartados",
  "/esteira",
  "/fontes",
  "/marca",
  "/memoria",
];

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div
        aria-hidden="true"
        className="flex h-[26px] w-[26px] items-center justify-center rounded-[7px] bg-ink"
      >
        <div className="h-2.5 w-2.5 rounded-full border-2 border-[#B9BCFF] border-r-transparent" />
      </div>
      <span className="text-[15px] font-bold tracking-[-0.01em]">
        Content Create
      </span>
    </div>
  );
}

/**
 * Shell da UI v2: sidebar persistente (≥ 768px) e barra superior + inferior no
 * celular. Contagens vêm do servidor (layout).
 *
 * `data-brand-id` é a marca em que a tela foi aberta; `callApi` a envia em toda
 * chamada (DEC-048). O `key` no conteúdo descarta o que estava digitado se a
 * marca mudar por baixo, para nunca gravar os campos de uma na outra.
 */
export function AppShell({
  counts,
  brandId,
  brands,
  footer,
  children,
}: {
  counts: NavCounts;
  brandId: string;
  /** Marcas em uso. */
  brands: BrandSummary[];
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const current = brands.find((b) => b.id === brandId) ?? brands[0];
  return (
    <div data-brand-id={brandId} className="flex min-h-screen bg-bg text-ink">
      <BrandTab id={brandId} />
      <nav
        aria-label="Navegação principal"
        className="sticky top-0 hidden h-screen w-[248px] flex-none flex-col gap-[18px] overflow-y-auto border-r border-line bg-surface-2 px-3.5 py-5 md:flex"
      >
        <BrandMark />
        {current && <BrandSwitcher current={current} brands={brands} />}
        <SidebarNav counts={counts} enabled={ENABLED_ROUTES} />
        <div className="flex-1" />
        {footer}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-line bg-surface-2 px-5 py-3 md:hidden">
          <BrandMark />
          {current && (
            <BrandSwitcher current={current} brands={brands} compact />
          )}
        </header>
        <div
          key={brandId}
          className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0"
        >
          {children}
        </div>
      </div>

      <BottomNav counts={counts} enabled={ENABLED_ROUTES} />
    </div>
  );
}
