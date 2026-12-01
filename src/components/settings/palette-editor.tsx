"use client";

import { useEffect, useState } from "react";

import { BusyLabel } from "@/components/ui/busy-label";
import { StablePreview } from "@/components/ui/stable-preview";
import { matchPalette, PALETTES, type BaseTones } from "@/constants/palettes";
import type { TemplateStyle } from "@/types";
import { ColorField } from "./color-field";

const HEX = /^#[0-9a-fA-F]{6}$/;

const DARK: { key: keyof BaseTones; label: string }[] = [
  { key: "background", label: "Fundo" },
  { key: "surface", label: "Superfície" },
  { key: "grid", label: "Linhas" },
  { key: "title", label: "Título" },
  { key: "muted", label: "Texto secundário" },
];
const LIGHT: { key: keyof BaseTones; label: string }[] = [
  { key: "paper", label: "Papel" },
  { key: "ink", label: "Tinta (texto)" },
  { key: "inkMuted", label: "Tinta secundária" },
];
const ORDER: (keyof BaseTones)[] = [
  "background",
  "surface",
  "grid",
  "title",
  "muted",
  "paper",
  "ink",
  "inkMuted",
];

/** Estilos mostrados na prévia ao vivo: dois escuros, dois claros. */
const PREVIEW: { style: TemplateStyle; slide: number; label: string }[] = [
  { style: "terminal", slide: 1, label: "Terminal" },
  { style: "noturno", slide: 5, label: "Noturno" },
  { style: "editorial", slide: 2, label: "Editorial" },
  { style: "infografico", slide: 3, label: "Infográfico" },
];

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
function contrast(a: string, b: string): number {
  if (!HEX.test(a) || !HEX.test(b)) return 21;
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

/**
 * Cores base do post (DEC-030): paletas prontas + os 8 tons editáveis, com
 * prévia AO VIVO (antes de salvar) em dois estilos escuros e dois claros.
 * A cor de destaque continua por categoria (seção Categorias).
 */
export function PaletteEditor({
  colors,
  onChange,
  onSave,
  dirty,
  busy,
  disabled,
}: {
  colors: BaseTones;
  onChange: (next: BaseTones) => void;
  onSave: () => void;
  dirty: boolean;
  busy: boolean;
  disabled: boolean;
}) {
  const valid = ORDER.every((k) => HEX.test(colors[k]));
  const tones = ORDER.map((k) => colors[k].replace("#", "")).join(".");
  // Debounce: a prévia só pede imagens novas quando a pessoa para de mexer.
  const [previewTones, setPreviewTones] = useState(tones);
  useEffect(() => {
    if (!valid) return;
    const t = setTimeout(() => setPreviewTones(tones), 450);
    return () => clearTimeout(t);
  }, [tones, valid]);

  const current = matchPalette(colors);
  const darkContrast = contrast(colors.title, colors.background);
  const lightContrast = contrast(colors.ink, colors.paper);

  return (
    <section
      aria-label="Cores"
      className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-[640px] flex-col gap-1">
          <h2 className="m-0 text-base font-semibold">Cores do post</h2>
          <p className="m-0 text-[13px] leading-normal text-muted">
            Todas as cores dos estilos saem daqui: os tons escuros, os tons
            claros e, em Categorias, a cor de destaque de cada assunto. Escolha
            uma paleta pronta ou ajuste tom a tom; a prévia mostra o resultado
            antes de salvar.
          </p>
        </div>
        <button
          type="button"
          disabled={!dirty || !valid || disabled}
          onClick={onSave}
          className="h-11 rounded-[10px] border-0 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60"
        >
          <BusyLabel busy={busy} label="Salvar cores" busyLabel="Salvando…" />
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-muted">
          Paletas prontas{" "}
          <span className="font-normal">
            · {current ? "em uso" : "você está com uma paleta personalizada"}
          </span>
        </span>
        <div
          role="radiogroup"
          aria-label="Paletas prontas"
          className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5"
        >
          {PALETTES.map((pal) => {
            const on = pal.id === current;
            const t = pal.tones;
            return (
              <button
                key={pal.id}
                type="button"
                role="radio"
                aria-checked={on}
                title={pal.hint}
                onClick={() => onChange({ ...t })}
                className={`flex flex-col gap-2 rounded-xl p-2 text-left ${
                  on
                    ? "bg-accent-soft ring-2 ring-accent"
                    : "ring-1 ring-line hover:bg-surface-2"
                }`}
              >
                <span className="flex h-14 overflow-hidden rounded-lg">
                  <span
                    className="flex flex-1 flex-col justify-end gap-1 p-2"
                    style={{ background: t.background }}
                  >
                    <span
                      className="h-1.5 w-3/4 rounded-full"
                      style={{ background: t.title }}
                    />
                    <span
                      className="h-1 w-1/2 rounded-full"
                      style={{ background: t.muted }}
                    />
                  </span>
                  <span
                    className="flex flex-1 flex-col justify-end gap-1 p-2"
                    style={{ background: t.paper }}
                  >
                    <span
                      className="h-1.5 w-3/4 rounded-full"
                      style={{ background: t.ink }}
                    />
                    <span
                      className="h-1 w-1/2 rounded-full"
                      style={{ background: t.inkMuted }}
                    />
                  </span>
                </span>
                <span className="flex flex-col px-0.5">
                  <span className="text-[13px] font-semibold text-ink">
                    {pal.name}
                  </span>
                  <span className="truncate text-[11px] text-muted">
                    {pal.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <fieldset className="m-0 flex flex-col gap-3 rounded-xl border border-line-soft p-4">
          <legend className="px-1 text-[13px] font-semibold">
            Tons escuros{" "}
            <span className="font-normal text-muted">
              — Terminal, Manchete, Aurora, Noturno
            </span>
          </legend>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {DARK.map((f) => (
              <ColorField
                key={f.key}
                id={`c-${f.key}`}
                label={f.label}
                value={colors[f.key]}
                onChange={(v) => onChange({ ...colors, [f.key]: v })}
              />
            ))}
          </div>
          {darkContrast < 4.5 && (
            <p className="m-0 rounded-lg bg-warn-bg px-3 py-2 text-[13px] text-warn-ink">
              O título tem pouco contraste com o fundo (
              {darkContrast.toFixed(1)}
              :1). Para ler bem, o mínimo é 4,5:1.
            </p>
          )}
        </fieldset>
        <fieldset className="m-0 flex flex-col gap-3 rounded-xl border border-line-soft p-4">
          <legend className="px-1 text-[13px] font-semibold">
            Tons claros{" "}
            <span className="font-normal text-muted">
              — Editorial, Didático, Minimal, Jornal, Post, Suíço, Cartaz,
              Infográfico
            </span>
          </legend>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {LIGHT.map((f) => (
              <ColorField
                key={f.key}
                id={`c-${f.key}`}
                label={f.label}
                value={colors[f.key]}
                onChange={(v) => onChange({ ...colors, [f.key]: v })}
              />
            ))}
          </div>
          {lightContrast < 4.5 && (
            <p className="m-0 rounded-lg bg-warn-bg px-3 py-2 text-[13px] text-warn-ink">
              A tinta tem pouco contraste com o papel (
              {lightContrast.toFixed(1)}:1). Para ler bem, o mínimo é 4,5:1.
            </p>
          )}
          <p className="m-0 text-xs text-muted">
            Os estilos claros derivam daqui as suas variações (folha mais
            branca, linhas, painéis), então mudar o papel ou a tinta muda todos
            eles juntos.
          </p>
        </fieldset>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-muted">
          Prévia {dirty ? "(ainda não salva)" : ""}
        </span>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PREVIEW.map((p) => (
            <div key={p.style} className="flex flex-col gap-1.5">
              <StablePreview
                src={`/api/brand/sample?style=${p.style}&slide=${p.slide}&tones=${previewTones}`}
                alt={`Prévia da paleta no estilo ${p.label}`}
                width={1080}
                height={1350}
                className="w-full"
              />
              <span className="text-xs font-medium text-ink-2">{p.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
