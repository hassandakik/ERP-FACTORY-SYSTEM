import { validPersonnelName } from "./personnelSyncPlan";

function commandId(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid command ID");
  return id;
}

/**
 * TA Push USERINFO is an upsert, so only use this after reserving an unoccupied PIN
 * from a verified roster. It is intentionally not connected to live polling yet.
 * No password, card, face, fingerprint, photo or access configuration is transmitted.
 */
export function createNewPersonnelCommand(id: number, pin: string, name: string, maxNameBytes: number): string {
  if (!/^[1-9]\d{0,8}$/.test(pin)) throw new Error("Invalid new personnel PIN");
  if (!validPersonnelName(name, maxNameBytes)) throw new Error("Invalid personnel name");
  return `C:${commandId(id)}:DATA UPDATE USERINFO PIN=${pin}\tName=${name}\tPri=0\n`;
}

export function queryPersonnelCommand(id: number, pin: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(pin)) throw new Error("Invalid personnel PIN");
  return `C:${commandId(id)}:DATA QUERY USERINFO PIN=${pin}\n`;
}

export type PersonnelCommandReceipt = { id: number; result: number };

/** Strict allowlist; no user credentials or biometric payloads in acknowledgements. */
export function parsePersonnelCommandReceipt(body: string): PersonnelCommandReceipt {
  if (Buffer.byteLength(body, "utf8") > 256) throw new Error("Invalid receipt");
  const match = /^ID=([1-9]\d{0,15})&Return=(-?\d{1,9})&CMD=DATA\r?\n?$/.exec(body);
  if (!match) throw new Error("Unsupported receipt");
  return { id: commandId(Number(match[1])), result: Number(match[2]) };
}

/** A receipt is not proof of device content or face enrollment. */
export function classifyPersonnelCommandReceipt(receipt: PersonnelCommandReceipt) {
  return receipt.result < 0 ? "rejected" : "acknowledged";
}

/** Only a verified firmware-specific face-only scan code is evidence of enrollment. */
export function verifiedFaceScan(
  scan: { verifyMode: number; occurredAt: Date | null },
  confirmedFaceCodes: readonly number[],
  linkedAt: Date
) {
  return Boolean(scan.occurredAt && scan.occurredAt >= linkedAt && confirmedFaceCodes.includes(scan.verifyMode));
}
