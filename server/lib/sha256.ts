import { createHash, type BinaryLike } from "node:crypto";

/** The SHA-256 fingerprint of text (as UTF-8) or bytes, in lowercase hex. Stored fingerprints depend on this output. */
export function sha256Hex(value: BinaryLike): string {
  return createHash("sha256").update(value).digest("hex");
}
