import { createPublicKey, verify } from "node:crypto";
import { z } from "zod";

export const PRODUCTION_OTW_CONFIRMATION = "TRANSFER APPROVED OTW IN PRODUCTION";
const sha = z.string().regex(/^[0-9a-f]{64}$/);
const date = z.string().datetime({ offset: true });
const approvalSchema = z.strictObject({
  version: z.literal("properties-production-otw-v1"),
  approvalId: z.string().uuid(),
  operatorUserId: z.string().min(1).max(100),
  propertiesCompanyId: z.number().int().positive(),
  erpCompanyId: z.number().int().positive(),
  host: z.string().min(1),
  database: z.string().min(1),
  systemIdentifier: z.string().regex(/^\d{1,20}$/),
  releaseCommit: z.string().regex(/^[0-9a-f]{40}$/),
  requestDigest: sha,
  scopeDigest: sha,
  approvedAt: date,
  expiresAt: date,
  backup: z.strictObject({
    reference: z.string().regex(/^[a-zA-Z0-9_.:-]{8,128}$/),
    archiveSha256: sha,
    sourceSystemIdentifier: z.string().regex(/^\d{1,20}$/),
    restoredSystemIdentifier: z.string().regex(/^\d{1,20}$/),
    restoredDatabase: z.string().min(1).max(63),
    restoreVerificationSha256: sha,
    createdAt: date,
    restoreVerifiedAt: date,
  }),
  accounting: z.strictObject({ evidenceSha256: sha, reviewedAt: date }),
});

export function productionOtwApproval(env = process.env, now = Date.now()) {
  if (
    env.PROPERTIES_PRODUCTION_OTW_ENABLE !== "APPROVED_SINGLE_CUTOVER" ||
    env.PROPERTIES_TEST_CUTOVER_ENABLE ||
    env.NODE_ENV !== "production"
  )
    return null;
  try {
    const raw = env.PROPERTIES_PRODUCTION_OTW_APPROVAL ?? "";
    const signature = env.PROPERTIES_PRODUCTION_OTW_SIGNATURE ?? "";
    const verifierKey = env.PROPERTIES_PRODUCTION_OTW_VERIFY_KEY;
    if (!raw || raw.length > 4096 || !/^[a-f0-9]{128}$/.test(signature) || !verifierKey) return null;
    const key = createPublicKey(verifierKey);
    if (
      key.asymmetricKeyType !== "ed25519" ||
      !verify(null, Buffer.from(raw, "utf8"), key, Buffer.from(signature, "hex"))
    )
      return null;
    const { data: approval, success } = approvalSchema.safeParse(JSON.parse(raw));
    if (
      !success ||
      env.RENDER_GIT_COMMIT !== approval.releaseCommit ||
      approval.propertiesCompanyId === approval.erpCompanyId
    )
      return null;
    const db = new URL(env.DATABASE_URL ?? "");
    if (
      !["postgres:", "postgresql:"].includes(db.protocol) ||
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
      db.hostname !== approval.host ||
      decodeURIComponent(db.pathname.slice(1)) !== approval.database ||
      /copy|test|demo|rehearsal/i.test(approval.database)
    )
      return null;
    if (
      approval.backup.sourceSystemIdentifier !== approval.systemIdentifier ||
      approval.backup.restoredSystemIdentifier === approval.systemIdentifier ||
      approval.backup.restoredDatabase.toLowerCase() === approval.database.toLowerCase()
    )
      return null;
    const backup = Date.parse(approval.backup.createdAt);
    const restoreVerified = Date.parse(approval.backup.restoreVerifiedAt);
    const review = Date.parse(approval.accounting.reviewedAt);
    const approve = Date.parse(approval.approvedAt);
    const expiry = Date.parse(approval.expiresAt);
    if (!(
      backup <= restoreVerified &&
      restoreVerified <= review &&
      review <= approve &&
      approve <= now &&
      now < expiry &&
      expiry - review <= 2 * 60 * 60 * 1000 &&
      expiry - backup <= 24 * 60 * 60 * 1000
    ))
      return null;
    return approval;
  } catch {
    return null;
  }
}
