"use client";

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
  value,
  options,
  loading,
  onChange,
}: {
  value: string | null | undefined;
  options: PhotoOption[];
  loading: boolean;
  onChange: (next: string | null | undefined) => void;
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
            ? "Este rascunho ainda não tem imagens próprias — use “Buscar nova imagem” na capa."
            : value === undefined
              ? "Automática: a esteira escolhe a foto que mais combina com o texto (slides seguidos não repetem foto)."
              : value === null
                ? "Este slide sai só com texto."
                : (chosen?.credit ?? "Foto escolhida.")}
      </span>
    </div>
  );
}
