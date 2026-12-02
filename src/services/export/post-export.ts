// Exportação do post aprovado/em revisão em outros formatos de arquivo
// (DEC-029): além do PNG do agendador, SVG (vetor, abre editável no
// Figma/Illustrator/Inkscape), PDF (multi-página, uma por slide) e PSD
// (Photoshop — imagem final + camadas de texto ocultas com o conteúdo
// editável). Função pura de composição: recebe os slides já montados
// (`buildDraftSlides`) e o `PostRenderer`, devolve o(s) arquivo(s) prontos
// para download — não grava nada no disco (ação separada da aprovação,
// DEC-011 intacto).

import { PDFDocument } from "pdf-lib";
import { zipSync, type Zippable } from "fflate";
import { writePsdBuffer, type Layer, type Psd } from "ag-psd";

import { DIMENSIONS } from "@/constants/rendering";
import { AppError } from "@/lib/errors";
import type { PostData, PostFormat, PostRenderer } from "@/types";

export type ExportFormat = "png" | "svg" | "pdf" | "psd";

export interface ExportedFile {
  filename: string;
  buffer: Buffer;
  contentType: string;
}

const CONTENT_TYPE: Record<ExportFormat, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  psd: "image/vnd.adobe.photoshop",
};

function requireVector(
  renderer: PostRenderer,
): asserts renderer is PostRenderer & {
  renderVector: NonNullable<PostRenderer["renderVector"]>;
} {
  if (!renderer.renderVector) {
    throw new AppError(
      "Este renderer não suporta exportação vetorial (SVG/PDF/PSD).",
      501,
      "EXPORT_UNSUPPORTED",
    );
  }
}

/** Nome de arquivo seguro a partir do título (sem acentos/símbolos — downloads). */
function slugify(text: string): string {
  const base = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base.slice(0, 60) || "post";
}

/**
 * Embute camadas de texto OCULTAS (título, gancho/corpo, legenda, crédito)
 * sobre o fundo. Ficam escondidas por padrão para não duplicar visualmente o
 * texto já desenhado no PNG de fundo — o designer liga a camada que quiser
 * para recuperar o texto real e reposicionar/editar à vontade no Photoshop.
 * Posições são genéricas (faixas do canvas), não o layout exato do template.
 */
function buildTextLayers(data: PostData, width: number): Layer[] {
  const margin = Math.round(width * 0.08);
  const maxWidth = width - margin * 2;
  const textLayer = (
    name: string,
    text: string,
    y: number,
    fontSize: number,
    bold = false,
  ): Layer => ({
    name,
    hidden: true,
    left: margin,
    top: y,
    right: margin + maxWidth,
    bottom: y + fontSize * 2,
    text: {
      text,
      transform: [1, 0, 0, 1, margin, y + fontSize],
      style: {
        font: { name: "ArialMT" },
        fontSize,
        fauxBold: bold,
        fillColor: { r: 17, g: 17, b: 17 },
      },
      paragraphStyle: { justification: "left" },
    },
  });

  const layers: Layer[] = [];
  layers.push(textLayer("Texto — título", data.shortTitle, 60, 54, true));
  if (data.lead) {
    layers.push(textLayer("Texto — gancho", data.lead, 300, 36, true));
  }
  if (data.body) {
    layers.push(textLayer("Texto — corpo", data.body, 380, 28));
  }
  const credit = `Fonte: ${data.sourceCredit} · ${data.date}`;
  layers.push(
    textLayer("Texto — crédito", credit, DIMENSIONS.square.height - 400, 22),
  );
  return layers;
}

/** Um PSD por slide: fundo (PNG final) + camadas de texto ocultas e editáveis. */
async function buildPsdFile(
  data: PostData,
  renderer: PostRenderer,
  format: PostFormat,
  name: string,
): Promise<ExportedFile> {
  requireVector(renderer);
  const vector = await renderer.renderVector(data, { format });

  const background: Layer = {
    name: "Fundo (imagem final)",
    imageData: {
      data: vector.pixels,
      width: vector.width,
      height: vector.height,
    },
  };

  const psd: Psd = {
    width: vector.width,
    height: vector.height,
    children: [background, ...buildTextLayers(data, vector.width)],
  };

  const buffer = Buffer.from(
    writePsdBuffer(psd, { invalidateTextLayers: true }),
  );
  return { filename: `${name}.psd`, buffer, contentType: CONTENT_TYPE.psd };
}

/** PNG final (o mesmo do agendador) — formato para postar. */
async function buildPngFile(
  data: PostData,
  renderer: PostRenderer,
  format: PostFormat,
  name: string,
): Promise<ExportedFile> {
  const image = await renderer.render(data, { format });
  return {
    filename: `${name}.png`,
    buffer: image.buffer,
    contentType: CONTENT_TYPE.png,
  };
}

async function buildSvgFile(
  data: PostData,
  renderer: PostRenderer,
  format: PostFormat,
  name: string,
): Promise<ExportedFile> {
  requireVector(renderer);
  const vector = await renderer.renderVector(data, { format });
  return {
    filename: `${name}.svg`,
    buffer: Buffer.from(vector.svg, "utf-8"),
    contentType: CONTENT_TYPE.svg,
  };
}

/** Um único PDF multi-página (uma página por slide, imagem full-bleed). */
async function buildPdfFile(
  slides: PostData[],
  renderer: PostRenderer,
  format: PostFormat,
  name: string,
): Promise<ExportedFile> {
  const { width, height } = DIMENSIONS[format];
  const pdf = await PDFDocument.create();
  for (const slide of slides) {
    const image = await renderer.render(slide, { format });
    const png = await pdf.embedPng(image.buffer);
    const page = pdf.addPage([width, height]);
    page.drawImage(png, { x: 0, y: 0, width, height });
  }
  const bytes = await pdf.save();
  return {
    filename: `${name}.pdf`,
    buffer: Buffer.from(bytes),
    contentType: CONTENT_TYPE.pdf,
  };
}

/** Nome de cada slide dentro do zip/pdf: post único = "post", carrossel = "slide-N". */
function slideName(index: number, total: number): string {
  return total === 1 ? "post" : `slide-${index + 1}`;
}

/**
 * Monta o(s) arquivo(s) de exportação para `format`. PDF sai sempre como um
 * único arquivo (multi-página); SVG/PSD saem um arquivo por slide — um só
 * post único vira um arquivo direto, carrossel vira um `.zip` com um arquivo
 * por slide (sem isso, Figma/Photoshop não teriam como abrir 10 PSDs de uma
 * vez por um único download).
 */
export async function buildExport(
  format: ExportFormat,
  slides: PostData[],
  renderer: PostRenderer,
  options: {
    format: PostFormat;
    baseName: string;
    /** Sufixo depois do nome encurtado (ex.: "slide-3") — nunca é cortado. */
    suffix?: string;
  },
): Promise<ExportedFile> {
  if (slides.length === 0) {
    throw new AppError("Nada para exportar.", 400, "EXPORT_EMPTY");
  }
  const baseName = options.suffix
    ? `${slugify(options.baseName)}-${slugify(options.suffix)}`
    : slugify(options.baseName);

  if (format === "pdf") {
    return buildPdfFile(slides, renderer, options.format, baseName);
  }

  const build =
    format === "png"
      ? buildPngFile
      : format === "svg"
        ? buildSvgFile
        : buildPsdFile;
  const files = await Promise.all(
    slides.map((slide, i) =>
      build(
        slide,
        renderer,
        options.format,
        slides.length === 1
          ? baseName
          : `${baseName}-${slideName(i, slides.length)}`,
      ),
    ),
  );

  if (files.length === 1) return files[0]!;

  const zipped: Zippable = {};
  for (const f of files) zipped[f.filename] = f.buffer;
  return {
    filename: `${baseName}-${format}.zip`,
    buffer: Buffer.from(zipSync(zipped)),
    contentType: "application/zip",
  };
}
