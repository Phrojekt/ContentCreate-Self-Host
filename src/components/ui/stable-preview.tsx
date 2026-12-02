"use client";

import { useEffect, useState } from "react";

/**
 * Prévia PNG do post que não "pisca" nem desloca a tela ao trocar de slide,
 * de estilo ou após salvar: a imagem anterior continua visível até a nova
 * terminar de carregar (pré-carregada fora da tela) e a caixa tem proporção
 * fixa. Enquanto carrega, só um selo discreto aparece por cima.
 */
export function StablePreview({
  src,
  alt,
  width,
  height,
  className = "",
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
}) {
  const [shown, setShown] = useState(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;
  const loading = shown !== src && !failed;

  useEffect(() => {
    if (src === shown) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setShown(src);
    };
    img.onerror = () => {
      if (!cancelled) setFailedSrc(src);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, shown]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-post-bg ${className}`}
      style={{ aspectRatio: `${width} / ${height}` }}
      aria-busy={loading}
    >
      {/* PNG renderizado sob demanda pelo route handler — next/image não se aplica. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={shown}
        alt={alt}
        width={width}
        height={height}
        className="h-full w-full object-contain"
      />
      {loading && (
        <span className="absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-full bg-toast/80 px-2.5 py-1 text-[11px] font-medium text-white">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
          Atualizando
        </span>
      )}
      {failed && (
        <span
          role="alert"
          className="absolute inset-x-2.5 bottom-2.5 rounded-lg bg-discard px-3 py-2 text-xs text-white"
        >
          Não foi possível gerar a prévia deste slide.
        </span>
      )}
    </div>
  );
}
