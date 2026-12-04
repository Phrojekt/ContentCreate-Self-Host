// Distribui as fotos da galeria pelos slides de CONTEXTO (DEC-037). Puro.
//
// Regras: só slides de contexto (nunca capa, número, comparação, citação ou
// fechamento); cada foto e cada slide uma vez; nunca dois slides seguidos com
// foto (carrossel de álbum cansa); a foto vai para o slide cujo texto mais
// conversa com o alt/nome do arquivo, e na falta de sinal segue a ordem.

import type { PostData } from "@/types";
import { imageRelevance } from "./image-policy";

export interface SupportPhoto {
  url: string;
  alt?: string;
}

function isContext(slide: PostData): boolean {
  if (!slide.body) return false;
  const t = slide.slideType;
  return t === undefined || t === "context";
}

/** Devolve os slides com `supportImageUrl` nos escolhidos (não muta a entrada). */
export function assignSupportImages(
  slides: PostData[],
  gallery: SupportPhoto[],
  /** Quantas fotos no máximo (default: todas da galeria). */
  max = gallery.length,
): PostData[] {
  if (gallery.length === 0 || max <= 0) return slides;

  // Escolhas manuais (edição) ficam como estão; a foto já usada à mão não
  // se repete em outro slide, e o automático não encosta num slide com foto.
  const pinned = new Set(
    slides.flatMap((s) => (s.supportImageUrl ? [s.supportImageUrl] : [])),
  );
  const photos = gallery.filter((p) => !pinned.has(p.url)).slice(0, max);
  const pairs: { photo: number; slide: number; score: number }[] = [];
  slides.forEach((s, slide) => {
    if (!isContext(s) || s.photoLocked || s.supportImageUrl) return;
    const text = `${s.lead ?? ""} ${s.body ?? ""}`;
    photos.forEach((p, photo) => {
      const score = imageRelevance(
        { url: p.url, origin: "article", ...(p.alt ? { alt: p.alt } : {}) },
        text,
      );
      pairs.push({ photo, slide, score });
    });
  });
  // Melhor casamento primeiro; empate → foto de maior nota, slide mais cedo.
  pairs.sort(
    (a, b) => b.score - a.score || a.photo - b.photo || a.slide - b.slide,
  );

  const usedPhoto = new Set<number>();
  const taken = new Map<number, string>();
  const hasPhoto = (i: number) =>
    taken.has(i) || Boolean(slides[i]?.supportImageUrl);
  for (const { photo, slide } of pairs) {
    if (usedPhoto.has(photo) || taken.has(slide)) continue;
    if (hasPhoto(slide - 1) || hasPhoto(slide + 1)) continue;
    usedPhoto.add(photo);
    taken.set(slide, photos[photo]!.url);
  }
  if (taken.size === 0) return slides;
  return slides.map((s, i) =>
    taken.has(i) ? { ...s, supportImageUrl: taken.get(i)! } : s,
  );
}
