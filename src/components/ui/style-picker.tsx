"use client";

import { TEMPLATE_STYLES } from "@/constants/rendering";
import type { TemplateStyle } from "@/types";

/**
 * Seletor de estilo visual (DEC-030) com miniaturas REAIS da capa em cada
 * estilo (PNG do renderer — o que se vê é o que sai). Os cartões têm tamanho
 * fixo (proporção do post) para nada se mexer enquanto as imagens carregam.
 */
export function StylePicker({
  value,
  defaultStyle,
  thumbSrc,
  ratio,
  onSelect,
  disabled = false,
  busyStyle = null,
}: {
  /** Estilo efetivo selecionado. */
  value: TemplateStyle;
  /** Padrão da Marca (ganha o selo "padrão"). */
  defaultStyle: TemplateStyle;
  /** URL da miniatura da capa naquele estilo. */
  thumbSrc: (style: TemplateStyle) => string;
  /** Proporção do post, ex. "1080 / 1350". */
  ratio: string;
  onSelect: (style: TemplateStyle) => void;
  disabled?: boolean;
  /** Estilo sendo salvo agora (mostra o indicador no cartão). */
  busyStyle?: TemplateStyle | null;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Estilo visual do post"
      className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2.5"
    >
      {TEMPLATE_STYLES.map((s) => {
        const on = s.id === value;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            title={s.description}
            onClick={() => {
              if (!on) onSelect(s.id);
            }}
            className={`group flex min-w-0 flex-col gap-1.5 rounded-xl p-1.5 text-left transition-colors disabled:cursor-wait ${
              on
                ? "bg-accent-soft ring-2 ring-accent"
                : "ring-1 ring-line hover:bg-surface-2"
            }`}
          >
            <span
              className="relative block w-full overflow-hidden rounded-lg bg-line-soft"
              style={{ aspectRatio: ratio }}
            >
              {/* PNG renderizado pelo route handler — next/image não se aplica. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={thumbSrc(s.id)}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
              />
              {s.id === defaultStyle && (
                <span className="absolute top-1.5 left-1.5 rounded bg-toast/85 px-1.5 py-px font-mono text-[10px] text-white">
                  padrão
                </span>
              )}
              {busyStyle === s.id && (
                <span className="absolute inset-0 flex items-center justify-center bg-surface/60">
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                </span>
              )}
            </span>
            <span className="truncate px-0.5 text-[13px] font-semibold text-ink">
              {s.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
