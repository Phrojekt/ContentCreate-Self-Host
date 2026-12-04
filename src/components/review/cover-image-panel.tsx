"use client";

import { useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { callApi } from "@/components/ui/client-api";
import { Dialog } from "@/components/ui/dialog";
import { IMAGE_ORIGIN_LABEL, type CoverImageInfo } from "@/lib/cover-image";
import type { PostImageChoice } from "@/types";

type Option = PostImageChoice & { current: boolean };
interface OptionsResponse {
  current: string | null;
  options: Option[];
  rejected: { url: string; reason: string }[];
}

const FORMAT_LABEL = { jpeg: "JPEG", png: "PNG", gif: "GIF" } as const;

function describe(info: CoverImageInfo): string {
  if (!info.url) return "";
  const parts: string[] = [];
  if (info.format) parts.push(FORMAT_LABEL[info.format]);
  if (info.width && info.height) parts.push(`${info.width}×${info.height}`);
  if (info.manual) parts.push("escolhida na Revisão");
  else if (info.origin) parts.push(IMAGE_ORIGIN_LABEL[info.origin]);
  if (!info.manual && info.score !== null) parts.push(`nota ${info.score}`);
  return parts.join(" · ");
}

/** Miniatura de imagem externa (sem referer: CDNs bloqueiam hotlink com ele). */
function Thumb({ src, alt }: { src: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- imagem externa arbitrária
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className="h-full w-full object-cover"
    />
  );
}

/**
 * Foto da capa na Revisão (DEC-034): mostra a escolhida pela esteira, por que
 * as outras caíram, e deixa trocar por outra foto válida da matéria, colar uma
 * URL ou ficar sem foto. Tudo revalidado no servidor.
 */
export function CoverImagePanel({
  draftId,
  editable,
  info,
  onChanged,
}: {
  draftId: string;
  editable: boolean;
  info: CoverImageInfo;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [data, setData] = useState<OptionsResponse | null>(null);
  const [customUrl, setCustomUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showRejected, setShowRejected] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [generating, setGenerating] = useState(false);

  async function generateNew() {
    setGenerating(true);
    setError(null);
    try {
      await callApi(`/api/drafts/${draftId}/image`, { method: "POST" });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao gerar.");
    } finally {
      setGenerating(false);
    }
  }

  async function toggleSupport() {
    setSupportBusy(true);
    setError(null);
    try {
      await callApi(`/api/drafts/${draftId}/image`, {
        method: "PUT",
        body: { support: info.supportOff },
      });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setSupportBusy(false);
    }
  }

  async function openDialog() {
    setOpen(true);
    setError(null);
    setData(null);
    setLoading(true);
    try {
      setData(
        await callApi<OptionsResponse>(`/api/drafts/${draftId}/image`, {
          method: "GET",
        }),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao buscar as fotos.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function choose(url: string | null) {
    setSaving(url ?? "none");
    setError(null);
    try {
      await callApi(`/api/drafts/${draftId}/image`, {
        method: "PUT",
        body: { url },
      });
      setOpen(false);
      setCustomUrl("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar a foto.");
    } finally {
      setSaving(null);
    }
  }

  const busy = saving !== null;

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">Foto da capa</span>
        {editable && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => void openDialog()}
            className="h-8 rounded-[8px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2"
          >
            Trocar foto
          </button>
        )}
      </div>

      {info.url ? (
        <div className="flex items-start gap-3">
          <div className="h-[60px] w-[96px] flex-none overflow-hidden rounded-lg bg-line-soft">
            <Thumb src={info.url} alt="Foto atual da capa" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 text-[13px] leading-[1.45]">
            <span className="text-ink">
              {info.checked
                ? describe(info) || "Foto validada"
                : "Foto do feed"}
            </span>
            {!info.checked && (
              <span className="text-muted">
                Rascunho anterior à verificação de imagem — confira se combina.
              </span>
            )}
            {info.judgeReason && !info.manual && (
              <span className="text-muted">
                Juiz visual: {info.judgeReason}
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">
          {info.manual
            ? "Sem foto — removida na Revisão."
            : info.checked
              ? "Sem foto: nenhuma imagem da matéria passou na verificação. A capa usa o layout sem foto."
              : "Sem foto na notícia. A capa usa o layout sem foto."}
        </p>
      )}

      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-2.5">
          <span className="text-[13px] text-muted">
            Foto de banco gratuito (licença de uso) ou ilustração própria —
            nunca a foto do portal.
          </span>
          <button
            type="button"
            disabled={generating}
            onClick={() => void generateNew()}
            className="h-8 rounded-[8px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2 disabled:opacity-50"
          >
            <BusyLabel
              busy={generating}
              label="Buscar nova imagem"
              busyLabel="Buscando… (até 2 min)"
            />
          </button>
          {error && !open && (
            <p role="alert" className="m-0 w-full text-[13px] text-discard">
              {error}
            </p>
          )}
        </div>
      )}

      {info.gallery.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line-soft pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-ink">
              Fotos nos slides internos
              <span className="font-normal text-muted">
                {" "}
                ·{" "}
                {info.supportOff
                  ? "desligadas"
                  : `${info.gallery.length} disponíveis`}
              </span>
            </span>
            {editable && (
              <button
                type="button"
                disabled={supportBusy}
                aria-pressed={!info.supportOff}
                onClick={() => void toggleSupport()}
                className="h-8 rounded-[8px] border border-line-field bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-2 disabled:opacity-50"
              >
                {info.supportOff ? "Ligar" : "Desligar"}
              </button>
            )}
          </div>
          <ul
            className={`m-0 flex list-none gap-2 p-0 ${info.supportOff ? "opacity-40" : ""}`}
          >
            {info.gallery.map((g) => (
              <li
                key={g.url}
                title={`${g.width}×${g.height} · nota ${g.score}`}
                className="h-[44px] w-[70px] flex-none overflow-hidden rounded-md bg-line-soft"
              >
                <Thumb src={g.url} alt="" />
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-muted">
            Entram nos slides de contexto, na foto que mais combina com o texto
            de cada um (nunca em dois slides seguidos).
          </p>
        </div>
      )}

      {info.rejected.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setShowRejected((v) => !v)}
            aria-expanded={showRejected}
            className="self-start text-[13px] font-medium text-ink-2 underline-offset-2 hover:underline"
          >
            {showRejected ? "Esconder" : "Ver"} {info.rejected.length}{" "}
            {info.rejected.length === 1
              ? "imagem descartada"
              : "imagens descartadas"}
          </button>
          {showRejected && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-muted">
              {info.rejected.map((r) => (
                <li key={r.url} className="break-words">
                  <span className="text-ink-2">{r.reason}</span> —{" "}
                  <span className="font-mono">
                    {r.url.replace(/^https?:\/\//, "").slice(0, 60)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => (busy ? undefined : setOpen(false))}
        title="Trocar a foto da capa"
        description="Fotos da matéria que passaram na verificação técnica (JPEG/PNG, resolução e proporção). A nota é só uma sugestão — a escolha é sua."
        maxWidth={680}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={busy || !info.url}
              onClick={() => void choose(null)}
              className="h-10 rounded-[10px] border border-line-field bg-surface px-3.5 text-[13px] font-medium text-discard disabled:opacity-50"
            >
              <BusyLabel
                busy={saving === "none"}
                label="Ficar sem foto"
                busyLabel="Removendo…"
              />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(false)}
              className="h-10 rounded-[10px] border border-line-field bg-surface px-3.5 text-[13px] font-medium text-ink"
            >
              Fechar
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {loading && (
            <p className="m-0 text-sm text-muted" role="status">
              Lendo a matéria e conferindo as fotos…
            </p>
          )}
          {data && data.options.length === 0 && (
            <p className="m-0 text-sm text-muted">
              Nenhuma foto da matéria passou na verificação. Cole o link de uma
              imagem abaixo ou fique sem foto.
            </p>
          )}
          {data && data.options.length > 0 && (
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
              {data.options.map((o) => (
                <li key={o.url}>
                  <button
                    type="button"
                    disabled={busy || o.current}
                    onClick={() => void choose(o.url)}
                    aria-label={`Usar foto ${o.width}×${o.height}, nota ${o.score}${o.current ? " (atual)" : ""}`}
                    className={`flex w-full flex-col overflow-hidden rounded-xl border text-left disabled:cursor-default ${
                      o.current
                        ? "border-ink ring-2 ring-ink/20"
                        : "border-line hover:border-ink-2"
                    }`}
                  >
                    <span className="block aspect-[4/3] w-full bg-line-soft">
                      <Thumb src={o.url} alt="" />
                    </span>
                    <span className="flex flex-col gap-0.5 px-2.5 py-2 text-xs">
                      <span className="font-semibold text-ink">
                        {saving === o.url
                          ? "Salvando…"
                          : o.current
                            ? "Atual"
                            : `Nota ${o.score}`}
                      </span>
                      <span className="text-muted">
                        {FORMAT_LABEL[o.format]} · {o.width}×{o.height}
                      </span>
                      <span className="truncate text-muted">
                        {IMAGE_ORIGIN_LABEL[o.origin]}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (customUrl.trim()) void choose(customUrl.trim());
            }}
          >
            <label
              htmlFor="cover-image-url"
              className="text-xs font-semibold text-muted"
            >
              Ou cole o link de uma imagem (JPEG ou PNG)
            </label>
            <div className="flex gap-2">
              <input
                id="cover-image-url"
                type="url"
                inputMode="url"
                placeholder="https://…/foto.jpg"
                value={customUrl}
                disabled={busy}
                onChange={(e) => setCustomUrl(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-field bg-surface px-3 text-sm text-ink"
              />
              <button
                type="submit"
                disabled={busy || !customUrl.trim()}
                className="h-10 flex-none rounded-[10px] bg-ink px-3.5 text-[13px] font-medium text-surface disabled:opacity-50"
              >
                <BusyLabel
                  busy={saving !== null && saving === customUrl.trim()}
                  label="Usar"
                  busyLabel="Conferindo…"
                />
              </button>
            </div>
          </form>

          {error && (
            <p
              role="alert"
              className="m-0 rounded-xl bg-discard-soft px-4 py-3 text-sm text-discard"
            >
              {error}
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
