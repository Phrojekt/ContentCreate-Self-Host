import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import { projectConfig } from "@config/project.config";
import {
  DEFAULT_FORMAT,
  DIMENSIONS,
  IMAGE_ACCEPT_HEADER,
  IMAGE_FETCH_TIMEOUT_MS,
  IMAGE_MAX_BYTES,
} from "@/constants/rendering";
import { detectImageFormat, mimeOf } from "@/services/imagery/image-sniff";
import {
  generatedFileOf,
  readGenerated,
} from "@/services/imagery/generated-store";
import { webpToJpeg } from "@/services/imagery/image-transcode";
import { logger } from "@/lib/logger";
import type {
  PostData,
  PostImage,
  PostRenderer,
  PostVector,
  RenderOptions,
  RenderTheme,
  TemplateVariant,
} from "@/types";
import { buildTemplate } from "./template";

type FetchFn = typeof fetch;

interface SatoriFont {
  name: string;
  data: Buffer;
  weight: 400 | 500 | 600 | 700 | 800;
  style: "normal" | "italic";
}

let fontCache: SatoriFont[] | null = null;

/**
 * Descobre o diretório das fontes de um pacote `@fontsource/*` funcionando
 * tanto no Node puro (tsx CLI) quanto no servidor Next.js. No Turbopack,
 * `import.meta.url`/`require.resolve` devolvem um caminho virtual com o
 * placeholder `[project]` que não existe no disco — por isso testamos
 * candidatos reais e usamos o primeiro que existir.
 */
function resolveFontsDir(pkg: string, probeFont: string): string {
  const candidates: string[] = [
    // Raiz do projeto — real em ambos os runtimes (CLI e Next rodam do root).
    join(process.cwd(), "node_modules", "@fontsource", pkg, "files"),
  ];
  try {
    const require = createRequire(import.meta.url);
    candidates.push(
      join(
        dirname(require.resolve(`@fontsource/${pkg}/package.json`)),
        "files",
      ),
    );
  } catch {
    // require.resolve pode falhar/retornar caminho virtual sob bundler — ignora.
  }
  const found = candidates.find((dir) => existsSync(join(dir, probeFont)));
  if (!found) {
    throw new Error(
      `Fontes ${pkg} não encontradas. Procurado em:\n${candidates.join("\n")}`,
    );
  }
  return found;
}

/**
 * Carrega as duas famílias do brand guide (sec 4): Inter para "voz humana"
 * (400 corpo/citação, 600 rótulo de estatística, 700 gancho, 800 manchete) e
 * JetBrains Mono para "dado/sistema" (500 rótulos, 700 contador/valores).
 * Satori aceita `.woff`.
 */
function loadFonts(): SatoriFont[] {
  if (fontCache) return fontCache;

  const interDir = resolveFontsDir("inter", "inter-latin-400-normal.woff");
  const monoDir = resolveFontsDir(
    "jetbrains-mono",
    "jetbrains-mono-latin-500-normal.woff",
  );

  const inter = (weight: SatoriFont["weight"]): SatoriFont => ({
    name: "Inter",
    data: readFileSync(join(interDir, `inter-latin-${weight}-normal.woff`)),
    weight,
    style: "normal",
  });
  const mono = (weight: SatoriFont["weight"]): SatoriFont => ({
    name: "JetBrains Mono",
    data: readFileSync(
      join(monoDir, `jetbrains-mono-latin-${weight}-normal.woff`),
    ),
    weight,
    style: "normal",
  });

  // Display (DEC-030): Fraunces (serifada — estilos editoriais) e Space
  // Grotesk (geométrica — estilos de cartaz/tecnologia).
  const serifDir = resolveFontsDir(
    "fraunces",
    "fraunces-latin-400-normal.woff",
  );
  const groteskDir = resolveFontsDir(
    "space-grotesk",
    "space-grotesk-latin-700-normal.woff",
  );
  const serif = (
    weight: SatoriFont["weight"],
    style: SatoriFont["style"] = "normal",
  ): SatoriFont => ({
    name: "Fraunces",
    data: readFileSync(
      join(serifDir, `fraunces-latin-${weight}-${style}.woff`),
    ),
    weight,
    style,
  });
  const grotesk = (weight: SatoriFont["weight"]): SatoriFont => ({
    name: "Space Grotesk",
    data: readFileSync(
      join(groteskDir, `space-grotesk-latin-${weight}-normal.woff`),
    ),
    weight,
    style: "normal",
  });

  fontCache = [
    inter(400),
    inter(600),
    inter(700),
    inter(800),
    mono(500),
    mono(700),
    serif(400),
    serif(400, "italic"),
    serif(600),
    serif(600, "italic"),
    serif(800),
    grotesk(500),
    grotesk(700),
  ];
  return fontCache;
}

export interface SatoriRendererOptions {
  /** Injetável para testes (default: `fetch` global). */
  fetchFn?: FetchFn;
  /** Timeout do prefetch da imagem de fundo (default 8s). */
  timeoutMs?: number;
  /** Mapa de temas por variante (injetável para testes). Default: config. */
  themes?: Partial<Record<TemplateVariant, RenderTheme>>;
}

/**
 * `PostRenderer` via Satori (template → SVG) + resvg (SVG → PNG) — DEC-009.
 *
 * Imports nativos (`satori`, `@resvg/resvg-js`) são dinâmicos para não carregar
 * binário em quem só importa a lógica pura do template. A imagem de fundo é
 * pré-buscada e embutida como data URI; qualquer falha cai para fundo sólido
 * (robustez — imagem ruim/ausente nunca quebra o layout).
 */
export class SatoriRenderer implements PostRenderer {
  readonly id = "satori";

  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;
  private readonly themes: Partial<Record<TemplateVariant, RenderTheme>>;

  constructor(options: SatoriRendererOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? IMAGE_FETCH_TIMEOUT_MS;
    this.themes = options.themes ?? projectConfig.templates;
  }

  private resolveTheme(variant: TemplateVariant | undefined): RenderTheme {
    const key = variant ?? "default";
    return (
      this.themes[key] ?? this.themes["default"] ?? projectConfig.theme.design
    );
  }

  async render(data: PostData, options?: RenderOptions): Promise<PostImage> {
    const { buffer, width, height, format } = await this.renderAll(
      data,
      options,
    );
    return { buffer, width, height, format };
  }

  /**
   * Variante vetorial (DEC-029): mesmo SVG do Satori antes de rasterizar +
   * RGBA cru do PNG já rasterizado — base das exportações SVG/PDF/PSD, sem
   * renderizar duas vezes.
   */
  async renderVector(
    data: PostData,
    options?: RenderOptions,
  ): Promise<PostVector> {
    return this.renderAll(data, options);
  }

  private async renderAll(
    data: PostData,
    options?: RenderOptions,
  ): Promise<PostVector> {
    const format = options?.format ?? DEFAULT_FORMAT;
    const { width, height } = DIMENSIONS[format];

    const safeData = await this.resolveBackground(data);
    const theme = this.resolveTheme(data.variant);
    const tree = buildTemplate(safeData, format, theme);

    const { default: satori } = await import("satori");
    const svg = await satori(tree as unknown as Parameters<typeof satori>[0], {
      width,
      height,
      fonts: loadFonts(),
    });

    const { Resvg } = await import("@resvg/resvg-js");
    const rendered = new Resvg(svg, {
      fitTo: { mode: "width", value: width },
    }).render();
    const buffer = rendered.asPng();
    const pixels = rendered.pixels;

    return { buffer, pixels, svg, width, height, format };
  }

  /**
   * Troca as URLs de imagem (fundo da capa e foto de apoio, DEC-037) por data
   * URIs embutidos; em falha, remove SÓ a imagem que falhou.
   */
  private async resolveBackground(data: PostData): Promise<PostData> {
    if (!data.backgroundImageUrl && !data.supportImageUrl) return data;
    // Tira SÓ a imagem. Antes devolvia um objeto novo com título/fonte/data e
    // perdia todo o resto (estilo, categoria, teaser, contador): a capa de
    // notícia com foto webp/avif sempre saía no estilo Terminal, sem cor da
    // categoria — "a capa não troca de template, só os slides seguintes".
    const { backgroundImageUrl, supportImageUrl, ...rest } = data;
    const [bg, support] = await Promise.all([
      this.resolveImage(backgroundImageUrl, "Imagem de fundo"),
      this.resolveImage(supportImageUrl, "Foto de apoio"),
    ]);
    return {
      ...rest,
      ...(bg ? { backgroundImageUrl: bg } : {}),
      ...(support ? { supportImageUrl: support } : {}),
    };
  }

  private async resolveImage(
    url: string | undefined,
    label: string,
  ): Promise<string | null> {
    if (!url) return null;
    const dataUri = await this.fetchImageAsDataUri(url);
    if (!dataUri) {
      logger.warn({ url }, `${label} indisponível — layout sem a imagem`);
    }
    return dataUri;
  }

  private async fetchImageAsDataUri(url: string): Promise<string | null> {
    // Ilustração gerada por IA (DEC-042): vem do disco, não da rede.
    const generated = generatedFileOf(url);
    if (generated) {
      const data = await readGenerated(generated);
      return data ? `data:image/jpeg;base64,${data.toString("base64")}` : null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      // Pede só formatos que o resvg decodifica: CDNs com negociação de
      // formato devolvem JPEG/PNG na mesma URL que serviria webp (DEC-034).
      const res = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { Accept: IMAGE_ACCEPT_HEADER },
      });
      if (!res.ok) return null;

      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.byteLength === 0 || bytes.byteLength > IMAGE_MAX_BYTES) {
        return null;
      }
      // O formato vem dos BYTES, não do Content-Type: CDN que diz "image/jpeg"
      // e entrega webp quebrava a capa (layer em branco por cima do texto).
      const format = detectImageFormat(bytes);
      if (format === "webp") {
        // Sem decoder no resvg: converte para JPEG no servidor (DEC-039).
        const jpeg = await webpToJpeg(bytes);
        if (!jpeg) return null;
        return `data:image/jpeg;base64,${jpeg.data.toString("base64")}`;
      }
      const mime = mimeOf(format);
      if (!mime) return null;
      return `data:${mime};base64,${bytes.toString("base64")}`;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
