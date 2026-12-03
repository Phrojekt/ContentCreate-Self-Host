// Bytes mínimos de cabeçalho de cada formato — suficientes para sniff/dimensões.

/** PNG com IHDR declarando largura×altura (+ padding até `size` bytes). */
export function pngBytes(width: number, height: number, size = 20_000): Buffer {
  const b = Buffer.alloc(Math.max(size, 33));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

/** JPEG: SOI + APP0 (16 bytes) + SOF0 com altura/largura. */
export function jpegBytes(
  width: number,
  height: number,
  size = 20_000,
): Buffer {
  const b = Buffer.alloc(Math.max(size, 64));
  let i = 0;
  b[i++] = 0xff;
  b[i++] = 0xd8; // SOI
  b[i++] = 0xff;
  b[i++] = 0xe0; // APP0
  b.writeUInt16BE(16, i);
  i += 16; // length 16 (inclui os 2 bytes do tamanho)
  b[i++] = 0xff;
  b[i++] = 0xc0; // SOF0
  b.writeUInt16BE(17, i);
  i += 2;
  b[i++] = 8; // precisão
  b.writeUInt16BE(height, i);
  i += 2;
  b.writeUInt16BE(width, i);
  i += 2;
  return b;
}

export function webpBytes(size = 20_000): Buffer {
  const b = Buffer.alloc(size);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(size - 8, 4);
  b.write("WEBPVP8 ", 8, "ascii");
  return b;
}

export function avifBytes(size = 20_000): Buffer {
  const b = Buffer.alloc(size);
  b.writeUInt32BE(28, 0);
  b.write("ftypavif", 4, "ascii");
  return b;
}

export function gifBytes(width: number, height: number, frames = 1): Buffer {
  const b = Buffer.alloc(20_000);
  b.write("GIF89a", 0, "ascii");
  b.writeUInt16LE(width, 6);
  b.writeUInt16LE(height, 8);
  for (let f = 0; f < frames; f++) {
    const at = 100 + f * 50;
    b[at] = 0x21;
    b[at + 1] = 0xf9;
    b[at + 2] = 0x04;
  }
  return b;
}

/** Response fake com os bytes dados. */
export function imageResponse(
  data: Buffer,
  contentType = "image/jpeg",
): Response {
  return new Response(new Uint8Array(data), {
    status: 200,
    headers: { "content-type": contentType },
  });
}
