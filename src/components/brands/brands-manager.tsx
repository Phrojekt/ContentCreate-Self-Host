"use client";

import { useState } from "react";

import { callApi } from "@/components/ui/client-api";
import { btnSecondary, Dialog } from "@/components/ui/dialog";
import type { BrandSummary } from "@/lib/brand";
import { NewBrandDialog } from "./new-brand-dialog";
import { openBrand } from "./open-brand";

const btn =
  "h-10 rounded-[10px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink disabled:opacity-50";

/** Todas as marcas da instalação: abrir, criar, arquivar e reativar. */
export function BrandsManager({
  brands,
  currentId,
}: {
  brands: BrandSummary[];
  currentId: string;
}) {
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<BrandSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = brands.filter((b) => !b.archived);

  async function setArchived(brand: BrandSummary, archived: boolean) {
    setBusy(true);
    setError(null);
    try {
      await callApi(`/api/brands/${brand.id}`, {
        method: "PATCH",
        body: { archived },
      });
      // Arquivou a aberta: segue na primeira que sobrou.
      const next =
        archived && brand.id === currentId
          ? (active.find((b) => b.id !== brand.id)?.id ?? currentId)
          : currentId;
      openBrand(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
      setBusy(false);
      setTarget(null);
    }
  }

  return (
    <section
      aria-label="Marcas"
      className="rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">Marcas</h2>
        <button type="button" onClick={() => setCreating(true)} className={btn}>
          + Nova marca
        </button>
      </div>
      <p className="m-0 mb-4 max-w-[720px] text-[13px] leading-normal text-muted">
        Cada marca tem fila, fontes, memória e visual próprios. Arquivar tira a
        marca da lista e das rodadas automáticas, sem apagar nada.
      </p>
      {error && (
        <p
          role="alert"
          className="m-0 mb-3 rounded-xl bg-discard-soft px-4 py-3 text-sm text-discard"
        >
          {error}
        </p>
      )}
      <ul className="m-0 flex list-none flex-col p-0">
        {brands.map((b) => (
          <li
            key={b.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line-soft py-3"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold">
                {b.name}
                {b.id === currentId && (
                  <span className="ml-2 text-xs font-medium text-accent-ink">
                    aberta
                  </span>
                )}
                {b.archived && (
                  <span className="ml-2 text-xs font-medium text-muted">
                    arquivada
                  </span>
                )}
              </span>
              <span className="text-xs text-muted">
                {b.handle} · {b.networkLabel} · {b.pending} para revisar
              </span>
            </span>
            {b.archived ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void setArchived(b, false)}
                aria-label={`Reativar ${b.name}`}
                className={btn}
              >
                Reativar
              </button>
            ) : (
              <>
                {b.id !== currentId && (
                  <button
                    type="button"
                    onClick={() => openBrand(b.id)}
                    aria-label={`Abrir ${b.name}`}
                    className={btn}
                  >
                    Abrir
                  </button>
                )}
                {active.length > 1 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setTarget(b)}
                    aria-label={`Arquivar ${b.name}`}
                    className={btn}
                  >
                    Arquivar
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        open={target !== null}
        role="alertdialog"
        maxWidth={480}
        onClose={() => setTarget(null)}
        title={`Arquivar ${target?.name ?? ""}?`}
        description="Ela sai da troca de marca e das rodadas automáticas. Rascunhos, fontes e memória ficam guardados, e dá para reativar aqui quando quiser."
        footer={
          <>
            <button
              type="button"
              data-autofocus
              onClick={() => setTarget(null)}
              className={btnSecondary}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => target && void setArchived(target, true)}
              className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
            >
              Arquivar
            </button>
          </>
        }
      />
      <NewBrandDialog open={creating} onClose={() => setCreating(false)} />
    </section>
  );
}
