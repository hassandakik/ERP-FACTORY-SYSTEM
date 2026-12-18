import { Writable } from "stream";
import { finished } from "stream/promises";
import { logger } from "../../../lib/logger";

import path from "path";
import { ZipArchive } from "archiver";

export type ShippingZipEntry = { name: string; data: Buffer };

/**
 * Concatenate ZIP chunks without Buffer.concat(). The process-wide export
 * bridge intentionally replaces large application-owned Buffer.concat() calls
 * on ZIP/PDF download routes with zero-length deferred marker buffers. That is
 * correct for final HTTP delivery, but this route must inspect the completed
 * archive before it sets response headers, so a deferred marker looks like a
 * broken 0-byte ZIP. Copying into the final buffer directly keeps ZIP assembly
 * local and lets the response bridge handle only the finished response.
 */
function concatShippingZipChunks(chunks: Buffer[]): Buffer {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  if (totalLength === 0) return Buffer.alloc(0);

  const combined = Buffer.allocUnsafe(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    chunk.copy(combined, offset);
    offset += chunk.length;
  }
  return combined;
}

/**
 * Build the entire archive before touching the HTTP response.
 *
 * Use a write-only sink rather than a PassThrough/readable collector. The ZIP
 * bytes are captured in the Writable's write callback, which is the exact path
 * Archiver pipes through and cannot race readable-side flow/end events.
 */
export async function buildShippingZipBuffer(entries: ShippingZipEntry[]): Promise<Buffer> {
  if (entries.length === 0) {
    throw new Error("Download failed");
  }

  const archive = new ZipArchive({ zlib: { level: 6 } });
  const chunks: Buffer[] = [];
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });

  archive.on("warning", (warning) => {
    logger.warn("Warning while generating shipping ZIP package", { warning });
  });
  archive.on("error", (archiveError) => output.destroy(archiveError));
  archive.pipe(output);

  for (const entry of entries) {
    archive.append(entry.data, { name: entry.name });
  }

  const outputFinished = finished(output);
  const finalizePromise = archive.finalize();
  await Promise.all([finalizePromise, outputFinished]);

  const zipBuffer = concatShippingZipChunks(chunks);
  if (zipBuffer.length === 0) {
    logger.error("shipping_zip_zero_bytes", {
      entryCount: entries.length,
      archivePointer: archive.pointer(),
    });
    throw new Error("Download failed");
  }

  return zipBuffer;
}
