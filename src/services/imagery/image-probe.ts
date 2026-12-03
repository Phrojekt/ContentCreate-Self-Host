// Sonda de imagem (I/O, DEC-034): baixa os bytes com guardas e devolve os
// fatos (formato real, dimensões, peso). Nunca lança — falha vira `ok: false`.

import {
  IMAGE_ACCEPT_HEADER,
  IMAGE_FETCH_TIMEOUT_MS,
  IMAGE_MAX_BYTES,
} from "@/constants/rendering";
import { isPublicHttpUrl } from "@/lib/link-guard";
import { isNoScrapeUrl } from "@/lib/scrape-policy";
import { webpToJpeg } from "./image-transcode";
import type { ImageFacts } from "./image-policy";
import {
  detectImageFormat,
  isAnimatedGif,
  readImageDimensions,
} from "./image-sniff";

export type ProbeResult =
  | { ok: true; facts: ImageFacts; data: Buffer }
  | { ok: false; reason: string };

export type ImageProbe = (url: string) => Promise<ProbeResult>;

export interface ProbeOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

/** Baixa e inspeciona UMA imagem. */
export async function probeImage(
  url: string,
  options: ProbeOptions = {},
): Promise<ProbeResult> {
  // SSRF: o servidor só busca hosts públicos; redes sociais nunca (DEC-035).
  if (!isPublicHttpUrl(url)) return { ok: false, reason: "host não público" };
  if (isNoScrapeUrl(url)) {
    return { ok: false, reason: "imagem de rede social (não reutilizada)" };
  }

  const fetchFn = options.fetchFn ?? fetch;
  const maxBytes = options.maxBytes ?? IMAGE_MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? IMAGE_FETCH_TIMEOUT_MS,
  );
  try {
    const res = await fetchFn(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { Accept: IMAGE_ACCEPT_HEADER },
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };

    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > maxBytes)
      return { ok: false, reason: "arquivo pesado demais" };

    const data = Buffer.from(await res.arrayBuffer());
    if (data.byteLength > maxBytes) {
      return { ok: false, reason: "arquivo pesado demais" };
    }
    const format = detectImageFormat(data);
    if (format === "webp") {
      // CDN que só serve WebP: converte para JPEG (DEC-039).
      const jpeg = await webpToJpeg(data);
      if (!jpeg) {
        return { ok: false, reason: "WebP ilegível ou animado" };
      }
      return {
        ok: true,
        data: jpeg.data,
        facts: {
          format: "jpeg",
          width: jpeg.width,
          height: jpeg.height,
          bytes: jpeg.data.byteLength,
          animated: false,
        },
      };
    }
    const dims = readImageDimensions(data, format);
    return {
      ok: true,
      data,
      facts: {
        format,
        width: dims?.width ?? null,
        height: dims?.height ?? null,
        bytes: data.byteLength,
        animated: format === "gif" && isAnimatedGif(data),
      },
    };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return { ok: false, reason: aborted ? "tempo esgotado" : "falha de rede" };
  } finally {
    clearTimeout(timer);
  }
}
