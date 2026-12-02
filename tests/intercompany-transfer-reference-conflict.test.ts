/**
 * Only a unique violation on the pair's transfer reference becomes a conflict;
 * any other database error stays an internal failure.
 */
import { describe, expect, it } from "vitest";
import { isDuplicateTransferReference } from "../server/services/intercompany/transferReferenceConflict";

const pg = (code: string, constraint?: string) => Object.assign(new Error("db"), { code, constraint });

describe("duplicate intercompany transfer reference", () => {
  it("recognises the transfer-reference unique violation directly or behind a driver wrapper", () => {
    expect(isDuplicateTransferReference(pg("23505", "ic_payments_pair_transfer_ref"))).toBe(true);
    const wrapped = new Error("Failed query", { cause: pg("23505", "ic_payments_pair_transfer_ref") });
    expect(isDuplicateTransferReference(wrapped)).toBe(true);
  });

  it("leaves every other error alone", () => {
    expect(isDuplicateTransferReference(pg("23505", "vouchers_pkey"))).toBe(false);
    expect(isDuplicateTransferReference(pg("23503", "ic_payments_pair_transfer_ref"))).toBe(false);
    expect(isDuplicateTransferReference(new Error("boom"))).toBe(false);
    expect(isDuplicateTransferReference(null)).toBe(false);
    const loop: { cause?: unknown } = {};
    loop.cause = loop;
    expect(isDuplicateTransferReference(loop)).toBe(false);
  });
});
