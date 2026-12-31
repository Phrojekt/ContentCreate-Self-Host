"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import { btnSecondary, Dialog } from "@/components/ui/dialog";
import { SOCIAL_NETWORKS, type SocialNetwork } from "@/lib/settings-schema";
import { openBrand } from "./open-brand";

const input =
  "h-11 w-full rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink";

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

/** Cadastro mínimo de uma marca; o resto se ajusta em Fontes e Identidade. */
export function NewBrandDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [brandName, setBrandName] = useState("");
  const [handle, setHandle] = useState("");
  const [network, setNetwork] = useState<SocialNetwork>("instagram");
  const [niche, setNiche] = useState("");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keywords = words
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const ready =
    brandName.trim() && handle.trim() && niche.trim() && keywords.length > 0;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await callApi<{ id: string }>("/api/brands", {
        body: { brandName, handle, network, niche, keywords },
      });
      openBrand(id, "/fontes");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar a marca.");
      setBusy(false);
    }
  }

  if (!open) return null;
  // Fora da barra lateral: ela tem camada própria e a página ficaria por cima.
  return createPortal(
    <Dialog
      open={open}
      onClose={onClose}
      title="Nova marca"
      description="Ela começa com fila, fontes e memória próprias e vazias. O próximo passo é cadastrar as fontes de notícia."
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Cancelar
          </button>
          <button
            type="submit"
            form="new-brand"
            disabled={!ready || busy}
            className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <BusyLabel busy={busy} label="Criar marca" busyLabel="Criando…" />
          </button>
        </>
      }
    >
      <form
        id="new-brand"
        onSubmit={(e) => void create(e)}
        className="grid gap-4 md:grid-cols-2"
      >
        <Field id="nb-name" label="Nome da marca">
          <input
            id="nb-name"
            data-autofocus
            maxLength={40}
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            className={input}
          />
        </Field>
        <Field id="nb-handle" label="Perfil (@)">
          <input
            id="nb-handle"
            maxLength={41}
            value={handle}
            placeholder="@perfil"
            onChange={(e) => setHandle(e.target.value)}
            className={input}
          />
        </Field>
        <Field id="nb-network" label="Rede social">
          <select
            id="nb-network"
            value={network}
            onChange={(e) => setNetwork(e.target.value as SocialNetwork)}
            className={input}
          >
            {Object.entries(SOCIAL_NETWORKS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field id="nb-niche" label="Tema / nicho">
          <input
            id="nb-niche"
            maxLength={60}
            value={niche}
            placeholder="Ex.: Finanças pessoais"
            onChange={(e) => setNiche(e.target.value)}
            className={input}
          />
        </Field>
        <div className="md:col-span-2">
          <Field
            id="nb-words"
            label="Palavras do tema"
            hint="Separe por vírgula. Só entram notícias com ao menos uma delas."
          >
            <textarea
              id="nb-words"
              rows={2}
              value={words}
              placeholder="Ex.: investimento, renda fixa, orçamento"
              onChange={(e) => setWords(e.target.value)}
              className={`${input} h-auto py-2.5 leading-normal`}
            />
          </Field>
        </div>
        {error && (
          <p
            role="alert"
            className="m-0 rounded-xl bg-discard-soft px-4 py-3 text-sm text-discard md:col-span-2"
          >
            {error}
          </p>
        )}
      </form>
    </Dialog>,
    document.body,
  );
}
