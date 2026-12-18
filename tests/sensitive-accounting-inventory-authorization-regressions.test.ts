import { describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  financialOperationErrorStatus,
  financialOperationRequestPayload,
  optionalFinancialOperationInput,
  resolveFinancialOperationKey,
} from "../server/services/accounting/financialOperationRequest";
import { DurableFinancialOperationError } from "../server/services/accounting/durableFinancialOperation";
import { assertTransferNotAlreadyPostedTx } from "../server/services/inventory/transferCanonicalAlreadyPostedGuard";
import { decideAuthorization } from "../server/services/security/authorizationPolicy";

function request(input: {
  method?: string;
  path?: string;
  header?: string;
  body?: unknown;
} = {}): Request {
  return {
    method: input.method ?? "POST",
    path: input.path ?? "/api/vouchers/journal",
    body: input.body ?? {},
    get: (name: string) => name.toLowerCase() === "x-idempotency-key" ? input.header : undefined,
  } as Request;
}

describe("sensitive accounting regression boundaries", () => {
  it("requires one stable idempotency key and rejects conflicting transport identities", () => {
    expect(resolveFinancialOperationKey(request({ body: { clientRequestId: "request-1" } }))).toBe("request-1");
    expect(resolveFinancialOperationKey(request({ header: "request-1" }))).toBe("request-1");
    expect(() => resolveFinancialOperationKey(request({
      header: "header-key",
      body: { clientRequestId: "body-key" },
    }))).toThrowError(
      expect.objectContaining({ code: "FINANCIAL_OPERATION_IDEMPOTENCY_CONFLICT" })
    );
  });

  it("does not let the transport id contaminate the financial payload fingerprint", () => {
    const body = { clientRequestId: "retry-1", amount: "125.00", currency: "USD" };
    expect(financialOperationRequestPayload(body)).toEqual({ amount: "125.00", currency: "USD" });
    const first = optionalFinancialOperationInput(request({ body }), 12, "journal.create");
    const retry = optionalFinancialOperationInput(request({
      body: { ...body, clientRequestId: "retry-2" },
    }), 12, "journal.create");
    const changedAmount = optionalFinancialOperationInput(request({
      body: { ...body, amount: "126.00" },
    }), 12, "journal.create");
    expect(first.requestFingerprint).toBe(retry.requestFingerprint);
    expect(first.requestFingerprint).not.toBe(changedAmount.requestFingerprint);
    expect(first.companyId).toBe(12);
    expect(first.idempotencyKey).toBe("retry-1");
  });

  it("maps identity conflicts to HTTP 409 without disguising them as server errors", () => {
    const error = new DurableFinancialOperationError(
      "FINANCIAL_OPERATION_IDEMPOTENCY_CONFLICT",
      "conflicting request identity"
    );
    expect(financialOperationErrorStatus(error)).toBe(409);
  });
});

describe("sensitive inventory regression boundaries", () => {
  it("scopes canonical movement evidence to the requested company and all transfer writer types", async () => {
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [{ hasOpenMovement: false }] }) };
    await expect(assertTransferNotAlreadyPostedTx(tx, {
      companyId: 12,
      transferId: 44,
      voucherId: 55,
    })).resolves.toBeUndefined();

    const statement = new PgDialect().sqlToQuery(tx.execute.mock.calls[0][0]);
    expect(statement.sql).toContain("movement.company_id =");
    expect(statement.sql).toContain("movement.stock_item_id");
    expect(statement.sql).toContain("movement.location_id");
    expect(statement.params).toEqual(expect.arrayContaining([12, "44", "55"]));
    for (const sourceType of [
      "stock-transfer",
      "stock-transfer-import",
      "stock-transfer-import-multi-source",
      "voucher_stock_transfer_edit_reverse",
      "voucher_stock_transfer_edit_apply",
    ]) {
      expect(statement.sql).toContain(sourceType);
    }
  });

  it("fails closed rather than permitting repost when movement evidence is missing", async () => {
    const tx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
    await expect(assertTransferNotAlreadyPostedTx(tx, {
      companyId: 12,
      transferId: 44,
      voucherId: 55,
    })).rejects.toThrow("STOCK_TRANSFER_CANONICAL_EVIDENCE_UNVERIFIED");
  });
});

describe("sensitive authorization regression boundaries", () => {
  const base = {
    domain: "accounting" as const,
    action: "voucher.post",
    resource: { companyId: 22 },
    allowedRoles: ["Manager"],
    requiredPermissions: ["accounting.post"],
  };

  it.each(["Admin", "Developer"])(
    "does not allow privileged role %s to bypass tenant isolation",
    (role) => {
      expect(decideAuthorization({
        ...base,
        actor: { userId: 1, role, companyId: 11, permissions: ["accounting.post"] },
      })).toEqual({ effect: "deny", code: "CROSS_COMPANY_ACCESS_DENIED" });
    }
  );

  it("denies an ordinary manager whose accounting permission is absent", () => {
    expect(decideAuthorization({
      ...base,
      actor: { userId: 1, role: "Manager", companyId: 22, permissions: [] },
      resource: { companyId: 22 },
    })).toEqual({ effect: "deny", code: "PERMISSION_REQUIRED" });
  });

  it("denies a missing actor before evaluating company or role permissions", () => {
    expect(decideAuthorization({ ...base, actor: null })).toEqual({
      effect: "deny",
      code: "AUTHENTICATION_REQUIRED",
    });
  });
});
