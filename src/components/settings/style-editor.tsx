"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { callApi } from "@/components/ui/client-api";
import { StablePreview } from "@/components/ui/stable-preview";
import { StylePicker } from "@/components/ui/style-picker";
import { Toast, useToast } from "@/components/ui/toast";
import { TEMPLATE_STYLES } from "@/constants/rendering";
import type { TemplateStyle } from "@/types";

const SAMPLE_SLIDES = [1, 2, 3, 4, 5, 6] as const;
const SLIDE_NAMES = [
  "Capa",
  "Contexto",
  "Número",
  "Comparação",
  "Citação",
  "Fechamento",
];

/**
 * Estilo visual PADRÃO dos posts (DEC-030). Escolher salva na hora; cada
 * rascunho ainda pode trocar o próprio estilo no editor ou na Revisão.
 * Embaixo, o carrossel de demonstração inteiro no estilo selecionado.
 */
export function StyleEditor({
  initial,
  width,
  height,
}: {
  initial: TemplateStyle;
  width: number;
  height: number;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { toast, show, hide } = useToast();
  const [style, setStyle] = useState<TemplateStyle>(initial);
  const [saved, setSaved] = useState<TemplateStyle>(initial);
  const [busy, setBusy] = useState<TemplateStyle | null>(null);
  const [slide, setSlide] = useState(1);

  async function choose(next: TemplateStyle) {
    if (busy) return;
    setStyle(next);
    setBusy(next);
    try {
      await callApi("/api/settings", {
        method: "PATCH",
        body: { design: { style: next } },
      });
      setSaved(next);
      const name = TEMPLATE_STYLES.find((s) => s.id === next)?.name ?? next;
      show({
        message: `Estilo padrão: ${name}. Rascunhos sem estilo próprio já usam este.`,
      });
      startTransition(() => router.refresh());
    } catch (err) {
      setStyle(saved);
      show({
        message:
          err instanceof Error ? err.message : "Falha ao salvar o estilo.",
        tone: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  const current = TEMPLATE_STYLES.find((s) => s.id === style);
  const ratio = `${width} / ${height}`;

  return (
    <section
      aria-label="Estilo visual"
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-base font-semibold">Estilo visual padrão</h2>
        <p className="m-0 max-w-[720px] text-[13px] leading-normal text-muted">
          Cinco abordagens para o mesmo conteúdo. O estilo escolhido aqui vale
          para os rascunhos novos e para os que não têm estilo próprio; cada
          rascunho pode trocar o seu no editor ou na Revisão.
        </p>
      </div>

      <StylePicker
        value={style}
        defaultStyle={saved}
        ratio={ratio}
        thumbSrc={(s) => `/api/brand/sample?style=${s}`}
        onSelect={(s) => void choose(s)}
        disabled={busy !== null}
        busyStyle={busy}
      />

      <div className="grid gap-5 border-t border-line-soft pt-4 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <StablePreview
          src={`/api/brand/sample?style=${style}&slide=${slide}`}
          alt={`Demonstração do estilo ${current?.name ?? ""}, slide ${slide}`}
          width={width}
          height={height}
          className="w-full"
        />
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold">{current?.name}</span>
            <span className="text-[13px] leading-normal text-ink-2">
              {current?.description}
            </span>
          </div>
          <span className="text-xs font-semibold text-muted">
            Veja cada tipo de slide neste estilo
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SAMPLE_SLIDES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === slide}
                onClick={() => setSlide(n)}
                className={`h-10 rounded-[9px] border text-[13px] font-medium ${
                  n === slide
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-surface text-ink-2 hover:bg-surface-2"
                }`}
              >
                {SLIDE_NAMES[n - 1]}
              </button>
            ))}
          </div>
          <p className="m-0 text-xs text-muted">
            Conteúdo fictício de demonstração. As cores seguem a categoria
            padrão; nos posts reais, a cor vem da categoria de cada notícia.
          </p>
        </div>
      </div>
      <Toast toast={toast} onClose={hide} />
    </section>
  );
}
