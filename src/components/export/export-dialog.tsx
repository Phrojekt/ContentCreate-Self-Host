"use client";

import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { btnSecondary, Dialog } from "@/components/ui/dialog";
import { IconCheck, IconCopy, IconDownload } from "@/components/ui/icons";
import { TEMPLATE_STYLES } from "@/constants/rendering";
import type { TemplateStyle } from "@/types";

type Format = "png" | "pdf" | "svg" | "psd";
type Scope = "all" | "one";

const FORMATS: {
  id: Format;
  name: string;
  use: string;
  detail: (n: number) => string;
}[] = [
  {
    id: "png",
    name: "PNG",
    use: "Para postar",
    detail: (n) =>
      n > 1 ? `${n} imagens num .zip, na ordem do carrossel` : "1 imagem",
  },
  {
    id: "pdf",
    name: "PDF",
    use: "Carrossel num arquivo",
    detail: (n) =>
      `${n} ${n > 1 ? "páginas" : "página"} — bom para LinkedIn e para enviar para aprovação`,
  },
  {
    id: "svg",
    name: "SVG",
    use: "Figma e Illustrator",
    detail: (n) =>
      `Vetor${n > 1 ? `, ${n} arquivos num .zip` : ""}. O texto vira forma editável`,
  },
  {
    id: "psd",
    name: "PSD",
    use: "Photoshop",
    detail: (n) =>
      `Imagem final + camadas de texto ocultas${n > 1 ? `, ${n} arquivos num .zip` : ""}`,
  },
];

const LAST_FORMAT_KEY = "contentcreate:export-format";

function readLastFormat(): Format {
  try {
    const v = window.localStorage.getItem(LAST_FORMAT_KEY);
    return v === "pdf" || v === "svg" || v === "psd" ? v : "png";
  } catch {
    return "png";
  }
}

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Nome do arquivo vindo do `content-disposition` (ou um padrão). */
function filenameOf(res: Response, fallback: string): string {
  const cd = res.headers.get("content-disposition") ?? "";
  return /filename="([^"]+)"/.exec(cd)?.[1] ?? fallback;
}

/**
 * Exportação do post (DEC-029/DEC-030): escolhe formato, quais slides e,
 * se quiser, outro estilo — sem mudar o rascunho. Mostra as miniaturas do
 * que vai sair, o nome e o tamanho do arquivo, e copia a legenda. O download
 * é feito por `fetch` para o botão mostrar "Gerando…" e erros de verdade
 * (renderizar um carrossel em PSD leva alguns segundos).
 */
export function ExportDialog({
  open,
  onClose,
  draftId,
  title,
  captionText,
  totalSlides,
  style,
  width,
  height,
  schedulerFiles = [],
}: {
  open: boolean;
  onClose: () => void;
  draftId: string;
  title: string;
  /** Legenda + linha de hashtags, pronta para colar. */
  captionText: string;
  totalSlides: number;
  /** Estilo atual do rascunho. */
  style: TemplateStyle;
  width: number;
  height: number;
  /** PNGs já entregues na pasta do agendador (só aprovados). */
  schedulerFiles?: string[];
}) {
  // O diálogo só é montado quando abre: o estado inicial já é o da abertura
  // (último formato usado, estilo atual do rascunho).
  const [format, setFormat] = useState<Format>(readLastFormat);
  const [scope, setScope] = useState<Scope>("all");
  const [slide, setSlide] = useState(1);
  const [exportStyle, setExportStyle] = useState<TemplateStyle>(style);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const count = scope === "all" ? totalSlides : 1;
  const query = new URLSearchParams({ format });
  if (exportStyle !== style) query.set("style", exportStyle);
  if (scope === "one") query.set("slide", String(slide));

  async function download() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch(`/api/drafts/${draftId}/export?${query}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message ??
            `Não foi possível exportar (erro ${res.status}).`,
        );
      }
      const blob = await res.blob();
      const name = filenameOf(res, `post.${format}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDone(`${name} · ${formatBytes(blob.size)}`);
      try {
        window.localStorage.setItem(LAST_FORMAT_KEY, format);
      } catch {
        // Preferência opcional — sem armazenamento, segue o padrão (PNG).
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao exportar.");
    } finally {
      setBusy(false);
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(captionText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Não foi possível copiar — selecione a legenda e copie à mão.");
    }
  }

  const ratio = `${width} / ${height}`;
  const chosen = FORMATS.find((f) => f.id === format)!;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Exportar post"
      description={title}
      maxWidth={860}
      footer={
        <>
          <button
            type="button"
            onClick={() => void copyCaption()}
            className={`${btnSecondary} inline-flex items-center gap-2`}
          >
            {copied ? <IconCheck size={15} /> : <IconCopy size={15} />}
            <BusyLabel
              busy={copied}
              label="Copiar legenda"
              busyLabel="Legenda copiada"
            />
          </button>
          <button
            type="button"
            data-autofocus
            disabled={busy}
            onClick={() => void download()}
            className="inline-flex h-11 items-center gap-2 rounded-[10px] border-0 bg-accent px-5 text-sm font-semibold text-white disabled:opacity-60"
          >
            <IconDownload size={16} />
            <BusyLabel
              busy={busy}
              label={`Baixar ${chosen.name}`}
              busyLabel="Gerando…"
            />
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-[13px] font-semibold">Formato</legend>
          <div
            role="radiogroup"
            aria-label="Formato do arquivo"
            className="grid grid-cols-2 gap-2.5 md:grid-cols-4"
          >
            {FORMATS.map((f) => {
              const on = f.id === format;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${f.name} — ${f.use}: ${f.detail(count)}`}
                  onClick={() => setFormat(f.id)}
                  className={`flex flex-col gap-1 rounded-xl p-3 text-left ${
                    on
                      ? "bg-accent-soft ring-2 ring-accent"
                      : "ring-1 ring-line hover:bg-surface-2"
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[15px] font-bold text-ink">
                      {f.name}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${on ? "text-accent-ink" : "text-muted"}`}
                    >
                      {f.use}
                    </span>
                  </span>
                  <span className="min-h-[2lh] text-xs leading-snug text-ink-2">
                    {f.detail(count)}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
          <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
            <legend className="mb-2 text-[13px] font-semibold">
              Slides{" "}
              <span className="font-normal text-muted">
                {scope === "one"
                  ? `— só o ${slide} de ${totalSlides}; clique numa miniatura para trocar`
                  : `— todos os ${totalSlides}`}
              </span>
            </legend>
            {totalSlides > 1 && (
              <div
                role="radiogroup"
                aria-label="Quais slides"
                className="flex w-fit rounded-[10px] bg-chip p-[3px]"
              >
                {(
                  [
                    ["all", `Todos (${totalSlides})`],
                    ["one", "Só um slide"],
                  ] as [Scope, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={scope === k}
                    onClick={() => setScope(k)}
                    className={`h-9 rounded-lg px-3 text-[13px] ${
                      scope === k
                        ? "bg-surface font-semibold text-ink"
                        : "font-medium text-ink-2"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {Array.from({ length: totalSlides }, (_, i) => i + 1).map((n) => {
                const included = scope === "all" || n === slide;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-label={`Slide ${n}`}
                    aria-pressed={scope === "one" && n === slide}
                    onClick={() => {
                      setScope(totalSlides > 1 ? "one" : "all");
                      setSlide(n);
                    }}
                    className={`relative w-[84px] flex-none overflow-hidden rounded-lg transition-opacity ${
                      included ? "opacity-100" : "opacity-35"
                    } ${scope === "one" && n === slide ? "ring-2 ring-accent ring-offset-2" : "ring-1 ring-line"}`}
                    style={{ aspectRatio: ratio }}
                  >
                    {/* PNG do preview (route handler) — next/image não se aplica. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/drafts/${draftId}/preview?slide=${n}&style=${exportStyle}`}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 h-full w-full bg-line-soft object-cover"
                    />
                    <span className="absolute bottom-1 left-1 rounded bg-toast/80 px-1 font-mono text-[10px] text-white">
                      {String(n).padStart(2, "0")}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="export-style" className="text-[13px] font-semibold">
              Estilo
            </label>
            <select
              id="export-style"
              value={exportStyle}
              onChange={(e) => setExportStyle(e.target.value as TemplateStyle)}
              className="h-10 rounded-[10px] border border-line-field bg-surface px-2 text-sm"
            >
              {TEMPLATE_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.id === style ? " (atual)" : ""}
                </option>
              ))}
            </select>
            <span className="text-xs leading-snug text-muted">
              {exportStyle === style
                ? "O estilo do rascunho."
                : "Só este arquivo sai neste estilo; o rascunho não muda."}
            </span>
          </div>
        </div>

        <div
          role="status"
          aria-live="polite"
          className="flex min-h-10 items-center rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]"
        >
          {error ? (
            <span className="text-discard">{error}</span>
          ) : done ? (
            <span className="flex items-center gap-2 text-approve-ink">
              <IconCheck size={15} /> Baixado: {done}
            </span>
          ) : (
            <span className="text-ink-2">
              Vai baixar{" "}
              {count > 1 && format !== "pdf"
                ? `${count} arquivos`
                : "1 arquivo"}{" "}
              <strong className="font-semibold">{chosen.name}</strong> · {width}
              ×{height}
              {format === "png" || format === "pdf"
                ? " · pronto para publicar"
                : " · para editar"}
              .
            </span>
          )}
        </div>

        {schedulerFiles.length > 0 && (
          <details className="text-[13px]">
            <summary className="cursor-pointer text-muted">
              Arquivos já entregues na pasta do agendador (
              {schedulerFiles.length})
            </summary>
            <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
              {schedulerFiles.map((f) => (
                <li key={f}>
                  <a href={`/api/drafts/${draftId}/files/${f}`} download>
                    {f}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Dialog>
  );
}
