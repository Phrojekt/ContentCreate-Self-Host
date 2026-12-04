"use client";

import {
  NewImageRequest,
  type NewImageResponse,
} from "@/components/ui/new-image-request";
import type { PostImageChoice } from "@/types";

export type PhotoOption = Pick<PostImageChoice, "url" | "credit" | "alt">;

const tile =
  "relative flex h-[72px] w-[108px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] border text-[12px] font-medium";

/**
 * Foto de um slide de contexto na edição: automática (a esteira distribui a
 * galeria), sem foto, ou uma das imagens PRÓPRIAS do rascunho (DEC-045).
 * `value`: ausente = automática; `null` = sem foto; URL = escolhida.
 */
export function SlidePhotoPicker({
  draftId,
  slideText,
  value,
  options,
  loading,
  onChange,
  onAdded,
}: {
  draftId: string;
  /** Gancho/texto do slide: base da busca quando a descrição fica vazia. */
  slideText: string;
  value: string | null | undefined;
  options: PhotoOption[];
  loading: boolean;
  onChange: (next: string | null | undefined) => void;
  /** Imagens novas entraram no rascunho (recarregar a lista). */
  onAdded: (result: NewImageResponse) => void;
}) {
  const ring = (on: boolean) =>
    on
      ? "border-accent ring-2 ring-accent"
      : "border-line-field hover:border-ink-2";
  const chosen = options.find((o) => o.url === value);

  return (
    <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
      <span className="text-[13px] font-semibold">
        Foto do slide{" "}
        <span className="font-normal text-muted">
          — só imagens próprias deste rascunho
        </span>
      </span>
      <div
        role="radiogroup"
        aria-label="Foto do slide"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === undefined}
          onClick={() => onChange(undefined)}
          className={`${tile} bg-surface text-ink ${ring(value === undefined)}`}
        >
          Automática
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          onClick={() => onChange(null)}
          className={`${tile} bg-surface text-ink ${ring(value === null)}`}
        >
          Sem foto
        </button>
        {options.map((o, i) => (
          <button
            key={o.url}
            type="button"
            role="radio"
            aria-checked={value === o.url}
            aria-label={`Imagem ${i + 1}${o.alt ? `: ${o.alt}` : ""}`}
            title={o.credit ?? undefined}
            onClick={() => onChange(o.url)}
            className={`${tile} ${ring(value === o.url)}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem própria servida pela API */}
            <img
              src={o.url}
              alt=""
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>
      <span className="text-xs text-muted">
        {loading
          ? "Carregando imagens…"
          : options.length === 0
            ? "Este rascunho ainda não tem imagens próprias — peça uma abaixo."
            : value === undefined
              ? "Automática: a esteira escolhe a foto que mais combina com o texto (slides seguidos não repetem foto)."
              : value === null
                ? "Este slide sai só com texto."
                : (chosen?.credit ?? "Foto escolhida.")}
      </span>
      <details className="rounded-xl border border-line-soft px-3 py-2">
        <summary className="cursor-pointer text-[13px] font-medium text-ink">
          Pedir imagem nova para este slide
        </summary>
        <div className="pt-2">
          <NewImageRequest
            draftId={draftId}
            target="gallery"
            placeholder="Descreva (opcional) — vazio usa o texto do slide"
            hint={slideText}
            onDone={(res) => {
              onAdded(res);
              // A nova já fica escolhida para este slide.
              if (res.added[0]) onChange(res.added[0].url);
            }}
          />
        </div>
      </details>
    </div>
  );
}
