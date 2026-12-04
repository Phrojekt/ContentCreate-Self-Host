// Troca manual da foto da capa na Revisão (DEC-034). O humano escolhe entre as
// fotos VÁLIDAS da matéria (ou cola uma URL), mas as regras técnicas valem
// igual: formato real JPEG/PNG/GIF, resolução e proporção — nada de webp nem
// arquivo quebrado chegando ao renderer. A nota não barra: quem decide é o humano.

import { galleryOf } from "@/lib/cover-image";
import { AppError } from "@/lib/errors";
import { isPublicHttpUrl } from "@/lib/link-guard";
import { isNoScrapeUrl } from "@/lib/scrape-policy";
import type {
  ImageCandidate,
  ImageSelection,
  NewsItem,
  PostImageChoice,
} from "@/types";
import { evaluateImageFacts, imageKey, isAcceptedFormat } from "./image-policy";
import { probeImage, type ImageProbe } from "./image-probe";
import { imageMetaOf, rankPostImages } from "./image-selector";

/** Teto de downloads ao montar as opções (o humano quer ver mais que 5). */
const OPTIONS_MAX_PROBES = 10;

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
  /** Candidatas da página da matéria (relê o HTML). `[]` se não leu. */
  pageCandidates: (url: string) => Promise<ImageCandidate[]>;
  save: (
    newsItemId: string,
    imageUrl: string | null,
    imageMeta: unknown,
  ) => Promise<void>;
  probe?: ImageProbe;
  /** Gerador de ilustração (modo gerado, DEC-042). Ausente → sem "gerar nova". */
  generate?: (item: NewsItem) => Promise<ImageSelection>;
  now?: () => Date;
}

export interface DraftImageOptions {
  current: string | null;
  options: (PostImageChoice & { current: boolean })[];
  rejected: { url: string; reason: string }[];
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

/** Fotos válidas da matéria, da melhor para a pior, + por que as outras caíram. */
export async function listDraftImageOptions(
  draftId: string,
  deps: DraftImageDeps,
): Promise<DraftImageOptions> {
  const ctx = await loadEditable(draftId, deps);
  const pageCandidates = isNoScrapeUrl(ctx.url)
    ? []
    : await deps.pageCandidates(ctx.url);
  const item: NewsItem = {
    title: ctx.title,
    summary: ctx.summary,
    url: ctx.url,
    canonicalUrl: ctx.url,
    source: ctx.source,
    publishedAt: ctx.publishedAt,
    ...(ctx.imageUrl ? { imageUrl: ctx.imageUrl } : {}),
    imageCandidates: pageCandidates,
  };
  const { valid, rejected } = await rankPostImages(item, {
    maxProbes: OPTIONS_MAX_PROBES,
    minScore: 0,
    ...(deps.probe ? { probe: deps.probe } : {}),
  });
  return {
    current: ctx.imageUrl,
    options: valid.map(({ choice }) => ({
      ...choice,
      current: choice.url === ctx.imageUrl,
    })),
    rejected,
  };
}

/**
 * Define a foto da capa (`url`) ou remove (`null`). A URL é baixada e validada
 * de novo — o cliente nunca impõe uma imagem que o renderer não aguenta.
 */
export async function setDraftImage(
  draftId: string,
  url: string | null,
  deps: DraftImageDeps,
): Promise<PostImageChoice | null> {
  const ctx = await loadEditable(draftId, deps);
  const now = (deps.now ?? (() => new Date()))();

  const keep = preservedMeta(ctx.imageMeta);

  if (url === null) {
    await deps.save(ctx.newsItemId, null, {
      checkedAt: now.toISOString(),
      chosen: null,
      rejected: [],
      manual: true,
      ...keep(null),
    });
    return null;
  }

  if (!isPublicHttpUrl(url)) {
    throw new AppError(
      "Informe um link público de imagem (http/https).",
      400,
      "INVALID_IMAGE_URL",
    );
  }
  if (isNoScrapeUrl(url)) {
    throw new AppError(
      "Imagens de redes sociais não são reaproveitadas (privacidade e direito de imagem).",
      422,
      "IMAGE_SOCIAL_BLOCKED",
    );
  }
  const result = await (deps.probe ?? probeImage)(url);
  if (!result.ok) {
    throw new AppError(
      `Não consegui baixar a imagem: ${result.reason}.`,
      422,
      "IMAGE_UNREADABLE",
    );
  }
  const problem = evaluateImageFacts(result.facts);
  const { format, width, height, bytes } = result.facts;
  if (problem || !isAcceptedFormat(format) || !width || !height) {
    throw new AppError(
      `Imagem recusada: ${problem ?? "inválida"}.`,
      422,
      "IMAGE_INVALID",
    );
  }
  const choice: PostImageChoice = {
    url,
    origin: "link",
    format,
    width,
    height,
    bytes,
    score: 100,
    relevance: 0,
    judgeReason: "escolhida na Revisão",
  };
  await deps.save(ctx.newsItemId, url, {
    checkedAt: now.toISOString(),
    chosen: choice,
    rejected: [],
    manual: true,
    ...keep(url),
  });
  return choice;
}

/**
 * Preserva do relatório anterior a galeria (sem a foto que virou capa — não
 * repete) e o interruptor das fotos internas.
 */
function preservedMeta(imageMeta: string | null | undefined) {
  const { gallery, supportOff } = galleryOf(imageMeta);
  return (coverUrl: string | null) => ({
    gallery: gallery.filter(
      (g) => !coverUrl || imageKey(g.url) !== imageKey(coverUrl),
    ),
    ...(supportOff ? { supportOff: true } : {}),
  });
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
