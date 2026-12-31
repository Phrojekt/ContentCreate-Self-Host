"use client";

import { useEffect, useRef, useState } from "react";

import { brandInitials, type BrandSummary } from "@/lib/brand";
import { NewBrandDialog } from "./new-brand-dialog";
import { openBrand } from "./open-brand";

function Badge({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-post-bg font-mono text-xs font-semibold text-[#9AA6FF]"
    >
      {brandInitials(name)}
    </span>
  );
}

/** Marca aberta + troca (DEC-048). `compact` = barra superior do celular. */
export function BrandSwitcher({
  current,
  brands,
  compact = false,
}: {
  current: BrandSummary;
  brands: BrandSummary[];
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-label={`Marca aberta: ${current.name}. Trocar de marca`}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2.5 rounded-xl border border-line bg-surface p-2 text-left hover:bg-chip/40 ${
          compact ? "h-11 max-w-[190px]" : "w-full"
        }`}
      >
        {!compact && <Badge name={current.name} />}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-ink">
            {current.name}
          </span>
          {!compact && (
            <span className="truncate text-xs text-muted">
              {current.handle} · {current.networkLabel}
            </span>
          )}
        </span>
        <svg
          aria-hidden="true"
          width={16}
          height={16}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="flex-none text-muted"
        >
          <path d="M8 10l4-4 4 4M8 14l4 4 4-4" />
        </svg>
      </button>

      {open && (
        <div
          className={`absolute top-full z-40 mt-1.5 flex flex-col rounded-xl border border-line bg-surface p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.16)] ${
            compact ? "right-0 w-[260px]" : "inset-x-0"
          }`}
        >
          <ul
            aria-label="Marcas"
            className="m-0 flex max-h-[320px] list-none flex-col gap-0.5 overflow-y-auto p-0"
          >
            {brands.map((b) => {
              const active = b.id === current.id;
              return (
                <li key={b.id}>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => (active ? setOpen(false) : openBrand(b.id))}
                    className={`flex w-full items-center gap-2.5 rounded-lg border-0 p-1.5 text-left ${
                      active
                        ? "bg-accent-soft-2"
                        : "bg-transparent hover:bg-chip/60"
                    }`}
                  >
                    <Badge name={b.name} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-ink">
                        {b.name}
                      </span>
                      <span className="truncate text-xs text-muted">
                        {b.handle}
                      </span>
                    </span>
                    {b.pending > 0 && (
                      <span
                        title={`${b.pending} para revisar`}
                        className="font-mono text-[11px] text-muted"
                      >
                        {b.pending}
                        <span className="sr-only"> para revisar</span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setCreating(true);
            }}
            className="mt-1 h-10 rounded-lg border-0 border-t border-line-soft bg-transparent px-2.5 text-left text-sm font-medium text-accent-ink hover:bg-chip/60"
          >
            + Nova marca
          </button>
        </div>
      )}
      <NewBrandDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
