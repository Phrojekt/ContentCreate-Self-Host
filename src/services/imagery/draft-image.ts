// Troca manual da imagem da capa na Revisão (DEC-034, endurecida em DEC-045).
// O humano escolhe entre as imagens PRÓPRIAS do rascunho (foto de banco com
// licença ou ilustração gerada, todas guardadas em /api/generated) ou fica sem
// foto. Fotos do portal da notícia e links colados NÃO são aceitos: o sistema
// não oferece nem permite o uso de imagem de terceiros (direito de imagem).
// A regra vale no servidor, não só na tela.

import { galleryOf } from "@/lib/cover-image";
import { AppError } from "@/lib/errors";
import type { ImageSelection, NewsItem, PostImageChoice } from "@/types";
import { isGeneratedUrl } from "./generated-store";
import { imageMetaOf } from "./image-selector";

export interface DraftImageContext {
  status: string;
  newsItemId: string;
  url: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: Date;
  imageUrl: string | null;
  /** Relatório atual (JSON) — a galeria e a chave `supportOff` são preservadas. */
  imageMeta?: string | null;
}

export interface DraftImageDeps {
  load: (draftId: string) => Promise<DraftImageContext | null>;
  save: (
    newsItemId: string,
    imageUrl: string | null,
    imageMeta: unknown,
  ) => Promise<void>;
  /** Busca imagem própria (banco ou IA). Ausente → sem "buscar nova". */
  generate?: (item: NewsItem) => Promise<ImageSelection>;
  now?: () => Date;
}

export interface DraftImageOptions {
  current: string | null;
  options: (PostImageChoice & { current: boolean })[];
}

/** Imagem própria: foto de banco licenciada ou ilustração gerada, guardada aqui. */
export function isOwnImage(c: { origin?: unknown; url?: unknown }): boolean {
  return (
    (c.origin === "stock" || c.origin === "generated") &&
    typeof c.url === "string" &&
    isGeneratedUrl(c.url)
  );
}

function parseMeta(
  imageMeta: string | null | undefined,
): Record<string, unknown> {
  if (!imageMeta) return {};
  try {
    const parsed: unknown = JSON.parse(imageMeta);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function asChoice(raw: unknown): PostImageChoice | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!isOwnImage(o)) return null;
  if (typeof o["width"] !== "number" || typeof o["height"] !== "number") {
    return null;
  }
  return o as unknown as PostImageChoice;
}

/** Capa e galeria do relatório que são imagens próprias (objetos completos, com crédito). */
function ownChoicesOf(imageMeta: string | null | undefined): {
  chosen: PostImageChoice | null;
  gallery: PostImageChoice[];
} {
  const meta = parseMeta(imageMeta);
  const gallery = Array.isArray(meta["gallery"])
    ? meta["gallery"].flatMap((g) => {
        const c = asChoice(g);
        return c ? [c] : [];
      })
    : [];
  return { chosen: asChoice(meta["chosen"]), gallery };
}

/** URLs das imagens próprias do rascunho (capa + galeria) — as únicas que um slide pode usar. */
export function ownImageUrls(
  imageMeta: string | null | undefined,
): Set<string> {
  const { chosen, gallery } = ownChoicesOf(imageMeta);
  return new Set(
    [chosen, ...gallery].flatMap((c) => (c && isOwnImage(c) ? [c.url] : [])),
  );
}

async function loadEditable(
  draftId: string,
  deps: DraftImageDeps,
): Promise<DraftImageContext> {
  const ctx = await deps.load(draftId);
  if (!ctx) throw new AppError("Rascunho não encontrado.", 404, "NOT_FOUND");
  if (ctx.status !== "PENDING") {
    throw new AppError(
      "Só rascunhos pendentes trocam de foto.",
      409,
      "DRAFT_NOT_EDITABLE",
    );
  }
  return ctx;
}

/**
 * Imagens próprias do rascunho (a da capa primeiro, depois as dos slides
 * internos). Não lê a página da notícia nem oferece foto de terceiros.
 */
export async function listDraftImageOptions(
  draftId: string,
  deps: DraftImageDeps,
): Promise<DraftImageOptions> {
  const ctx = await loadEditable(draftId, deps);
  const { chosen, gallery } = ownChoicesOf(ctx.imageMeta);
  const all = [...(chosen ? [chosen] : []), ...gallery].filter(
    (c, i, list) => list.findIndex((x) => x.url === c.url) === i,
  );
  return {
    current: ctx.imageUrl,
    options: all.map((c) => ({ ...c, current: c.url === ctx.imageUrl })),
  };
}

/**
 * Define a capa entre as imagens PRÓPRIAS do rascunho, ou remove a foto
 * (`null`). Qualquer outra URL (link colado, foto do portal, rede social) é
 * recusada. A capa anterior, se própria, vai para a galeria: dá para voltar.
 */
export async function setDraftImage(
  draftId: string,
  url: string | null,
  deps: DraftImageDeps,
): Promise<PostImageChoice | null> {
  const ctx = await loadEditable(draftId, deps);
  const now = (deps.now ?? (() => new Date()))();
  const { chosen: oldCover, gallery } = ownChoicesOf(ctx.imageMeta);
  const { supportOff } = parseSupportOff(ctx.imageMeta);

  const save = (
    cover: PostImageChoice | null,
    restOfGallery: PostImageChoice[],
  ) =>
    deps.save(ctx.newsItemId, cover?.url ?? null, {
      checkedAt: now.toISOString(),
      chosen: cover,
      rejected: [],
      manual: true,
      gallery: restOfGallery,
      ...(supportOff ? { supportOff: true } : {}),
    });

  if (url === null) {
    await save(null, oldCover ? [oldCover, ...gallery] : gallery);
    return null;
  }

  const wanted = [...(oldCover ? [oldCover] : []), ...gallery].find(
    (c) => c.url === url,
  );
  if (!wanted) {
    throw new AppError(
      "Só dá para usar as imagens próprias deste rascunho (banco de imagens com licença ou geradas). Fotos de terceiros e links externos não são aceitos.",
      422,
      "IMAGE_NOT_OWN",
    );
  }
  if (oldCover && oldCover.url === wanted.url) return wanted;
  await save(wanted, [
    ...(oldCover ? [oldCover] : []),
    ...gallery.filter((g) => g.url !== wanted.url),
  ]);
  return wanted;
}

function parseSupportOff(imageMeta: string | null | undefined): {
  supportOff: boolean;
} {
  return { supportOff: parseMeta(imageMeta)["supportOff"] === true };
}

/** Liga/desliga as fotos de apoio nos slides internos (DEC-037). */
export async function setDraftSupportPhotos(
  draftId: string,
  enabled: boolean,
  deps: DraftImageDeps,
): Promise<void> {
  const ctx = await loadEditable(draftId, deps);
  let meta: Record<string, unknown> = {};
  try {
    const parsed: unknown = ctx.imageMeta ? JSON.parse(ctx.imageMeta) : {};
    if (parsed && typeof parsed === "object") {
      meta = parsed as Record<string, unknown>;
    }
  } catch {
    // Relatório corrompido: recomeça só com o interruptor.
  }
  const { supportOff: _old, ...rest } = meta;
  void _old;
  await deps.save(ctx.newsItemId, ctx.imageUrl, {
    ...rest,
    ...(enabled ? {} : { supportOff: true }),
  });
}

/** Busca uma NOVA imagem própria (banco ou IA) para o rascunho (capa + galeria). */
export async function regenerateDraftImage(
  draftId: string,
  deps: DraftImageDeps,
): Promise<PostImageChoice | null> {
  const ctx = await loadEditable(draftId, deps);
  if (!deps.generate) {
    throw new AppError(
      "A busca de imagem própria está desligada (IMAGE_SOURCE=news).",
      409,
      "IMAGE_GENERATION_OFF",
    );
  }
  const selection = await deps.generate({
    title: ctx.title,
    summary: ctx.summary,
    url: ctx.url,
    canonicalUrl: ctx.url,
    source: ctx.source,
    publishedAt: ctx.publishedAt,
  });
  if (!selection.chosen) {
    throw new AppError(
      "Não encontrei uma imagem nova agora — o banco de imagens (ou o ComfyUI) está fora do ar?",
      503,
      "IMAGE_GENERATOR_UNAVAILABLE",
    );
  }
  const { supportOff } = galleryOf(ctx.imageMeta);
  await deps.save(ctx.newsItemId, selection.chosen.url, {
    ...imageMetaOf(selection, (deps.now ?? (() => new Date()))()),
    ...(supportOff ? { supportOff: true } : {}),
  });
  return selection.chosen;
}
