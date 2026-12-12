import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function createDeviceCredential(): string {
  return randomBytes(32).toString("hex");
}

export function hashDeviceCredential(credential: string): string {
  return createHash("sha256").update(credential, "utf8").digest("hex");
}

export function attendanceBearer(authorization: unknown): string | null {
  if (typeof authorization !== "string") return null;
  return /^Bearer ([a-f0-9]{64})$/.exec(authorization)?.[1] ?? null;
}

export function matchesDeviceCredential(credential: string, hash: string | null): boolean {
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hashDeviceCredential(credential), "hex"), Buffer.from(hash, "hex"));
}
