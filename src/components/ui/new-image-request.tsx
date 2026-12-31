"use client";

import { useRef, useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import { UPLOAD_MAX_BYTES } from "@/constants/rendering";
import type { PostImageChoice } from "@/types";

type Mode = "stock" | "generated";

const UPLOAD_MAX_MB = UPLOAD_MAX_BYTES / 1024 / 1024;

export interface NewImageResponse {
  chosen: PostImageChoice | null;
  added: PostImageChoice[];
}

/**
 * Pede imagens NOVAS para o rascunho: busca no banco de imagens (foto real
 * com licença) ou gera com a IA local (ComfyUI). A descrição é opcional —
 * vazia, usa o assunto da notícia (ou do slide). As novas SOMAM às que já
 * existem; nada é apagado.
 */
export function NewImageRequest({
  draftId,
  target,
  placeholder,
  hint,
  onDone,
}: {
  draftId: string;
  /** `cover` troca a capa; `gallery` só acrescenta opções. */
  target: "cover" | "gallery";
  placeholder: string;
  /** Texto usado quando a descrição fica vazia (ex.: gancho do slide). */
  hint?: string;
  onDone: (result: NewImageResponse) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<Mode | "upload" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function run(mode: Mode) {
    setBusy(mode);
    setError(null);
    setDone(null);
    try {
      const text = (prompt.trim() || hint?.trim() || "").slice(0, 300);
      const res = await callApi<NewImageResponse>(
        `/api/drafts/${draftId}/image`,
        { body: { mode, target, ...(text ? { prompt: text } : {}) } },
      );
      const n = res.added.length;
      const what = n === 1 ? "imagem nova" : "imagens novas";
      const from =
        mode === "generated"
          ? n === 1
            ? "gerada pela IA"
            : "geradas pela IA"
          : "do banco de imagens";
      setDone(
        `${n} ${what} ${from}${target === "gallery" ? " — a primeira já está neste slide" : " — a primeira virou a capa"}.`,
      );
      onDone(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao buscar imagem.");
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File) {
    setError(null);
    setDone(null);
    if (file.size > UPLOAD_MAX_BYTES) {
      setError(`Arquivo grande demais (máximo ${UPLOAD_MAX_MB} MB).`);
      return;
    }
    setBusy("upload");
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("target", target);
      const res = await callApi<NewImageResponse>(
        `/api/drafts/${draftId}/image/upload`,
        { body },
      );
      setDone(
        target === "gallery"
          ? "Foto enviada — já está neste slide."
          : "Foto enviada — virou a capa.",
      );
      onDone(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enviar a foto.");
    } finally {
      setBusy(null);
    }
  }

  const btn =
    "h-9 rounded-[8px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2 disabled:opacity-50";

  return (
    <div className="flex flex-col gap-2">
      <input
        type="text"
        value={prompt}
        maxLength={300}
        placeholder={placeholder}
        aria-label="Descreva a imagem (opcional)"
        onChange={(e) => setPrompt(e.target.value)}
        disabled={busy !== null}
        className="w-full rounded-[10px] border border-line-field bg-surface px-3 py-2 text-[13px] text-ink"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run("stock")}
          className={btn}
        >
          <BusyLabel
            busy={busy === "stock"}
            label="Buscar no banco"
            busyLabel="Buscando…"
          />
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run("generated")}
          className={btn}
        >
          <BusyLabel
            busy={busy === "generated"}
            label="Gerar com IA"
            busyLabel="Gerando… (até 2 min)"
          />
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
          className={btn}
        >
          <BusyLabel
            busy={busy === "upload"}
            label="Enviar foto"
            busyLabel="Enviando…"
          />
        </button>
        <input
          ref={fileRef}
          type="file"
          hidden
          aria-label="Foto do computador"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // permite reenviar o mesmo arquivo
            if (file) void upload(file);
          }}
        />
      </div>
      <span className="text-xs text-muted" role="status" aria-live="polite">
        {done ??
          "Banco: foto real com licença de uso. IA: ilustração gerada no seu computador (precisa do ComfyUI aberto). Enviar: só foto sua ou com autorização de uso. As novas se somam às atuais."}
      </span>
      {error && (
        <p role="alert" className="m-0 text-[13px] text-discard">
          {error}
        </p>
      )}
    </div>
  );
}
