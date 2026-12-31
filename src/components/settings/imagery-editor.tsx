"use client";

import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import type { AppSettingsData } from "@/lib/settings-schema";

type Imagery = AppSettingsData["imagery"];

const input =
  "w-full rounded-[10px] border border-line-field bg-surface px-3 py-2.5 text-sm leading-normal text-ink";

/** Imagens de reserva da marca, para quando nada casa com a notícia. */
export function ImageryEditor({
  initial,
  onSaved,
}: {
  initial: Imagery;
  onSaved: (message: string) => void;
}) {
  const [queries, setQueries] = useState(initial.fallbackQueries.join("\n"));
  const [concept, setConcept] = useState(initial.fallbackConcept);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next: Imagery = {
    fallbackQueries: queries
      .split("\n")
      .map((q) => q.trim())
      .filter(Boolean),
    fallbackConcept: concept.trim(),
  };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await callApi("/api/settings", {
        method: "PATCH",
        body: { imagery: next },
      });
      setSaved(next);
      onSaved("Imagens de reserva salvas — valem para as próximas imagens.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Imagens de reserva"
      className="rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-base font-semibold">Imagens de reserva</h2>
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={() => void save()}
          className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          <BusyLabel busy={busy} label="Salvar imagens" busyLabel="Salvando…" />
        </button>
      </div>
      <p className="m-0 mb-4 max-w-[720px] text-[13px] leading-normal text-muted">
        Usadas quando a IA não consegue sugerir uma imagem para a notícia. Fotos
        ainda passam pela conferência, então o post pode ficar sem foto. Escreva
        em inglês: os bancos de foto e o gerador entendem melhor.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="img-queries" className="text-[13px] font-semibold">
            Buscas no banco de fotos
          </label>
          <textarea
            id="img-queries"
            rows={4}
            value={queries}
            onChange={(e) => setQueries(e.target.value)}
            className={input}
          />
          <span className="text-xs text-muted">Uma por linha, até 10.</span>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="img-concept" className="text-[13px] font-semibold">
            Cena para a imagem gerada
          </label>
          <textarea
            id="img-concept"
            rows={4}
            maxLength={260}
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            className={input}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="m-0 mt-3 text-sm text-discard">
          {error}
        </p>
      )}
    </section>
  );
}
