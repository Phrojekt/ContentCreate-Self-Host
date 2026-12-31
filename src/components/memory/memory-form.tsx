"use client";

import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import { btnSecondary, Dialog } from "@/components/ui/dialog";
import {
  MEMORY_EXAMPLE_MAX,
  MEMORY_PINNED_MAX,
  MEMORY_RULE_MAX,
  memoryShapeError,
} from "@/lib/memory-rules";
import type { MemoryCard } from "./memory-board";

export interface CategoryOption {
  id: string;
  label: string;
}

const field =
  "w-full rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink";

const PLACEHOLDER = {
  PROCEDURAL:
    "Ex.: Nunca cite preço em dólar sem converter para reais ao lado.",
  EPISODIC:
    "Cole um post que represente bem o seu padrão: título, slides e legenda. Diga no começo para que tipo de notícia ele serve.",
};

/** Criar ou editar uma regra/exemplo da Memória (DEC-047). */
export function MemoryForm({
  card,
  categories,
  onClose,
  onSaved,
}: {
  /** Ausente = nova entrada. */
  card?: MemoryCard;
  categories: CategoryOption[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [kind, setKind] = useState<MemoryCard["kind"]>(
    card?.kind ?? "PROCEDURAL",
  );
  const [content, setContent] = useState(card?.content ?? "");
  const [category, setCategory] = useState(card?.category ?? "");
  const [pinned, setPinned] = useState(card?.pinned ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRule = kind === "PROCEDURAL";
  const max = isRule && pinned ? MEMORY_RULE_MAX : MEMORY_EXAMPLE_MAX;
  const text = content.trim();
  const problem = memoryShapeError({ kind, content: text, pinned });
  // Categoria que não existe mais na Identidade continua visível na lista.
  const orphan =
    category !== "" && !categories.some((c) => c.id === category)
      ? category
      : null;

  async function save() {
    setBusy(true);
    setError(null);
    const body = { content: text, category: category || null, pinned };
    try {
      if (card) {
        await callApi(`/api/memory/${encodeURIComponent(card.id)}`, {
          method: "PATCH",
          body,
        });
      } else {
        await callApi("/api/memory", { body: { kind, ...body } });
      }
      onSaved(
        `${isRule ? "Regra" : "Exemplo"} ${card ? "salv" : "criad"}${isRule ? "a" : "o"} — vale para os próximos rascunhos.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      maxWidth={640}
      onClose={() => (busy ? undefined : onClose())}
      title={
        card
          ? `Editar ${isRule ? "regra" : "exemplo"}`
          : "Nova entrada da memória"
      }
      description="O assistente consulta isto antes de escrever cada rascunho."
      footer={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={btnSecondary}
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy || text.length < 10 || problem !== null}
            onClick={() => void save()}
            className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <BusyLabel busy={busy} label="Salvar" busyLabel="Salvando…" />
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {!card && (
          <div role="radiogroup" aria-label="Tipo" className="flex gap-2">
            {(
              [
                ["PROCEDURAL", "Regra", "Uma instrução curta"],
                ["EPISODIC", "Exemplo", "Um post que serve de modelo"],
              ] as const
            ).map(([k, label, hint]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => {
                  setKind(k);
                  if (k === "EPISODIC") setPinned(false);
                }}
                className={`flex flex-1 flex-col rounded-xl border px-3.5 py-2.5 text-left ${
                  kind === k
                    ? "border-accent bg-accent-soft"
                    : "border-line-field bg-surface"
                }`}
              >
                <span className="text-sm font-semibold text-ink">{label}</span>
                <span className="text-xs text-muted">{hint}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label htmlFor="mem-content" className="text-[13px] font-semibold">
            Texto
          </label>
          <textarea
            id="mem-content"
            data-autofocus
            rows={isRule ? 5 : 12}
            maxLength={MEMORY_EXAMPLE_MAX}
            value={content}
            placeholder={PLACEHOLDER[kind]}
            onChange={(e) => setContent(e.target.value)}
            className={`${field} py-2.5 leading-normal`}
          />
          <span className="text-xs text-muted">
            {text.length}/{max}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="mem-category" className="text-[13px] font-semibold">
            Vale para
          </label>
          <select
            id="mem-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={`${field} h-11`}
          >
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            {orphan && (
              <option value={orphan}>{orphan} (categoria removida)</option>
            )}
          </select>
        </div>

        {isRule && (
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">Sempre usar</span>
              <span className="text-xs leading-normal text-muted">
                Entra em todo rascunho. Sem isso, a regra só entra quando
                combina com a notícia. No máximo {MEMORY_PINNED_MAX} ao mesmo
                tempo.
              </span>
            </span>
          </label>
        )}

        {(error ?? problem) && (
          <p
            role="alert"
            className="m-0 rounded-xl bg-discard-soft px-4 py-3 text-sm text-discard"
          >
            {error ?? problem}
          </p>
        )}
      </div>
    </Dialog>
  );
}
