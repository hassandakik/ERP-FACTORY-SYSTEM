import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { productionOtwApproval } from "../server/services/intercompany/propertiesProductionCutoverApproval";

const now = Date.parse("2026-12-08T13:00:00Z");
const testDigest = "a".repeat(64);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
function fixture() {
  const approval = {
    version: "properties-production-otw-v1",
    approvalId: "87b3019d-e7d9-4850-82bb-090f32fe0f00",
    operatorUserId: "approved-actor",
    propertiesCompanyId: 14,
    erpCompanyId: 1,
    host: "approved.erp.invalid",
    database: "erp_live",
    systemIdentifier: "123456",
    releaseCommit: "9".repeat(40),
    requestDigest: testDigest,
    scopeDigest: testDigest,
    approvedAt: "2026-12-08T12:55:00Z",
    expiresAt: "2026-12-08T13:35:00Z",
    backup: {
      reference: "provider-export:123",
      archiveSha256: testDigest,
      restoreVerificationSha256: testDigest,
      sourceSystemIdentifier: "123456",
      restoredSystemIdentifier: "999908",
      restoredDatabase: "erp_restore_rehearsal",
      createdAt: "2026-12-08T10:00:00Z",
      restoreVerifiedAt: "2026-12-08T12:00:00Z",
    },
    accounting: { reviewedAt: "2026-12-08T12:54:00Z", evidenceSha256: testDigest },
  };
  const env = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://test:synthetic@approved.erp.invalid/erp_live",
    RENDER_GIT_COMMIT: approval.releaseCommit,
    PROPERTIES_PRODUCTION_OTW_ENABLE: "APPROVED_SINGLE_CUTOVER",
    PROPERTIES_PRODUCTION_OTW_VERIFY_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    PROPERTIES_PRODUCTION_OTW_APPROVAL: "",
    PROPERTIES_PRODUCTION_OTW_SIGNATURE: "",
    PROPERTIES_TEST_CUTOVER_ENABLE: "",
  };
  const signed = () => {
    const raw = JSON.stringify(approval);
    env.PROPERTIES_PRODUCTION_OTW_APPROVAL = raw;
    env.PROPERTIES_PRODUCTION_OTW_SIGNATURE = sign(null, Buffer.from(raw), privateKey).toString("hex");
    return env;
  };
  return { approval, env, signed };
}

describe("production OTW approval (synthetic signatures)", () => {
  it("is locked by default and requires a verified signature on the exact manifest", () => {
    const f = fixture();
    expect(productionOtwApproval({}, now)).toBeNull();
    expect(productionOtwApproval(f.env, now)).toBeNull();
    expect(productionOtwApproval(f.signed(), now)).toEqual(f.approval);
    f.env.PROPERTIES_PRODUCTION_OTW_APPROVAL = f.env.PROPERTIES_PRODUCTION_OTW_APPROVAL.replace(
      "approved-actor",
      "wrong-actor"
    );
    expect(productionOtwApproval(f.env, now)).toBeNull();
  });
  it("rejects the same logical or physical restore and unverified ordering", () => {
    const f = fixture();
    f.approval.backup.restoredSystemIdentifier = f.approval.systemIdentifier;
    expect(productionOtwApproval(f.signed(), now)).toBeNull();
    f.approval.backup.restoredSystemIdentifier = "999908";
    f.approval.backup.restoredDatabase = "ERP_LIVE";
    expect(productionOtwApproval(f.signed(), now)).toBeNull();
    f.approval.backup.restoredDatabase = "erp_restore_rehearsal";
    f.approval.backup.restoreVerifiedAt = "2026-12-08T13:10:00Z";
    expect(productionOtwApproval(f.signed(), now)).toBeNull();
  });
  it("rejects expired review, wrong deployed commit, wrong host, and simultaneous demo permission", () => {
    const f = fixture();
    expect(productionOtwApproval(f.signed(), now + 3600000)).toBeNull();
    expect(productionOtwApproval({ ...f.env, RENDER_GIT_COMMIT: "0".repeat(40) }, now)).toBeNull();
    expect(
      productionOtwApproval({ ...f.env, DATABASE_URL: "postgres://test@wrong.erp.invalid/erp_live" }, now)
    ).toBeNull();
    expect(
      productionOtwApproval({ ...f.env, PROPERTIES_TEST_CUTOVER_ENABLE: "COMMIT_ISOLATED_TEST_ONLY" }, now)
    ).toBeNull();
  });
});
