// Armazenamento das imagens GERADAS por IA (DEC-042). Ficam em disco local
// (`data/generated/<id>.jpg`) e são servidas por `/api/generated/<id>.jpg`;
// o renderer lê direto do disco. O id é o hash do conteúdo (sem colisão, sem
// path traversal: só `[a-f0-9]{16}.jpg` é aceito).

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const GENERATED_ROUTE_PREFIX = "/api/generated/";
const FILE_RE = /^[a-f0-9]{16}\.jpg$/;

export function generatedDir(): string {
  return join(process.cwd(), "data", "generated");
}

/** URL relativa (mesma origem) de uma imagem gerada. */
export function generatedUrl(file: string): string {
  return `${GENERATED_ROUTE_PREFIX}${file}`;
}

export function isGeneratedUrl(url: string): boolean {
  return (
    url.startsWith(GENERATED_ROUTE_PREFIX) &&
    FILE_RE.test(url.slice(GENERATED_ROUTE_PREFIX.length))
  );
}

/** Nome de arquivo válido a partir da URL, ou `null`. */
export function generatedFileOf(url: string): string | null {
  const file = url.startsWith(GENERATED_ROUTE_PREFIX)
    ? url.slice(GENERATED_ROUTE_PREFIX.length)
    : url;
  return FILE_RE.test(file) ? file : null;
}

/** Grava o JPEG e devolve o nome do arquivo. */
export async function saveGenerated(jpeg: Buffer): Promise<string> {
  const file = `${createHash("sha256").update(jpeg).digest("hex").slice(0, 16)}.jpg`;
  await mkdir(generatedDir(), { recursive: true });
  await writeFile(join(generatedDir(), file), jpeg);
  return file;
}

/** Lê uma imagem gerada; `null` se o nome é inválido ou o arquivo não existe. */
export async function readGenerated(file: string): Promise<Buffer | null> {
  if (!FILE_RE.test(file)) return null;
  try {
    return await readFile(join(generatedDir(), file));
  } catch {
    return null;
  }
}
