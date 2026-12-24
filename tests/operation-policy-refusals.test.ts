import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
  getTraceContext,
  normaliseRouteTemplate,
  runWithTraceContext,
  updateTraceContext,
  withTraceSpan,
} from "../server/lib/traceContext";
import {
  requireMutationProvenance,
  UnsafeInputError,
  validateUnsafeOperationInput,
  type UnsafeFieldRule,
  type UnsafeOperationSchema,
} from "../server/services/security/unsafeOperationValidation";
import {
  appendSpLifecycleNote,
  assertSpContainerCancellable,
  assertSpSaleReversible,
  normalizeSpLifecycleReason,
  respondToSpLifecycleError,
  restoredSpLotQuantity,
  SpLifecycleError,
} from "../server/services/sp/spLifecyclePolicy";

describe("Supplier Partner reversals and cancellations", () => {
  it("asks for a reason between 5 and 500 characters", () => {
    expect(normalizeSpLifecycleReason("  wrong price ", "reverse the sale")).toBe("wrong price");
    expect(() => normalizeSpLifecycleReason(undefined, "reverse the sale")).toThrow(
      "A reason of at least 5 characters is required to reverse the sale."
    );
    expect(() => normalizeSpLifecycleReason("x".repeat(501), "cancellation")).toThrow(
      "The cancellation reason must be 500 characters or fewer."
    );
  });

  it("reverses only a posted sale", () => {
    expect(() => assertSpSaleReversible("POSTED")).not.toThrow();
    expect(() => assertSpSaleReversible("reversed")).toThrow("This Supplier Partner sale has already been reversed.");
    expect(() => assertSpSaleReversible("draft")).toThrow("Current status: draft.");
    expect(() => assertSpSaleReversible(null)).toThrow("Current status: unknown.");
  });

  const open = { status: "Open", offloadCount: 0, stockMovementCount: 0, usedPrepaidAmount: 0 };
  it.each([
    [{ status: "cancelled" }, "This Supplier Partner container has already been cancelled."],
    [{ status: "offloaded" }, "Only open Supplier Partner containers can be cancelled. Current status: offloaded."],
    [{ status: undefined }, "Only open Supplier Partner containers can be cancelled. Current status: unknown."],
    [{ offloadCount: 1 }, "Use the reverse-offload workflow instead."],
    [{ stockMovementCount: 1 }, "Use the reverse-offload workflow instead."],
    [
      { usedPrepaidAmount: 5 },
      "This container has prepaid charges that were already used and cannot be cancelled safely.",
    ],
  ])("does not cancel a container with %o", (over, message) => {
    expect(() => assertSpContainerCancellable(open)).not.toThrow();
    expect(() => assertSpContainerCancellable({ ...open, ...over })).toThrow(message);
  });

  it("restores a lot up to the quantity received and no further", () => {
    const lot = { qtyIn: "10", qtyRemaining: "4", qtyToRestore: "6", context: "Lot 3" };
    expect(restoredSpLotQuantity(lot)).toBe(10);
    expect(() => restoredSpLotQuantity({ ...lot, qtyToRestore: "7" })).toThrow(
      "Lot 3 would restore the lot above its original received quantity."
    );
    for (const qtyToRestore of ["0", "abc"]) {
      expect(() => restoredSpLotQuantity({ ...lot, qtyToRestore })).toThrow(
        "Lot 3 contains invalid stock quantities and cannot be reversed."
      );
    }
  });

  it("keeps earlier notes above the new entry and names an unknown user", () => {
    const note = { action: "SALE REVERSED" as const, reason: "wrong price", date: "2026-10-01" };
    expect(appendSpLifecycleNote({ ...note, existingNotes: " first ", username: "amal" })).toBe(
      "first\n[SALE REVERSED 2026-10-01 by amal] wrong price"
    );
    for (const username of [null, "  "]) {
      expect(appendSpLifecycleNote({ ...note, existingNotes: null, username })).toBe(
        "[SALE REVERSED 2026-10-01 by unknown user] wrong price"
      );
    }
  });

  it("answers its own errors with their status and leaves others to the caller", () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const fake: Partial<Response> = {};
    Object.assign(fake, { status });
    const res = fake as Response;
    expect(respondToSpLifecycleError(res, new Error("other"))).toBe(false);
    expect(status).not.toHaveBeenCalled();
    expect(respondToSpLifecycleError(res, new SpLifecycleError("Gone", "SP_LIFECYCLE_CONFLICT", 404))).toBe(true);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({ code: "SP_LIFECYCLE_CONFLICT", message: "Gone" });
  });
});

describe("input checks before a sensitive change", () => {
  const issuesOf = (payload: unknown, schema: UnsafeOperationSchema) => {
    try {
      validateUnsafeOperationInput({ payload, schema, operation: "test" });
      return [];
    } catch (error) {
      if (!(error instanceof UnsafeInputError)) throw error;
      return error.issues.map((issue) => `${issue.code} ${issue.path}`);
    }
  };

  it.each<[UnsafeFieldRule, unknown, boolean]>([
    [{ kind: "integer" }, 5, true],
    [{ kind: "integer" }, 5.5, false],
    [{ kind: "integer" }, "5", false],
    [{ kind: "positive-integer" }, 0, false],
    [{ kind: "finite-number" }, -1.5, true],
    [{ kind: "finite-number" }, Infinity, false],
    [{ kind: "finite-number" }, "1", false],
    [{ kind: "decimal" }, "12.345678", true],
    [{ kind: "decimal" }, "12.3456789", false],
    [{ kind: "decimal" }, 12, false],
    [{ kind: "boolean" }, false, true],
    [{ kind: "boolean" }, "no", false],
    [{ kind: "date" }, "2026-02-28", true],
    [{ kind: "date" }, "2026-02-30", false],
    [{ kind: "date" }, "28/02/2026", false],
    [{ kind: "date" }, 20260228, false],
    [{ kind: "enum", enumValues: ["a", "b"] }, "a", true],
    [{ kind: "enum", enumValues: ["a", "b"] }, "c", false],
    [{ kind: "enum" }, "a", false],
    [{ kind: "object" }, {}, true],
    [{ kind: "object" }, new Date(0), false],
    [{ kind: "array" }, [], true],
    [{ kind: "array" }, {}, false],
    [{ kind: "string", nullable: true }, null, true],
    [{ kind: "string" }, null, false],
  ])("rule %o with %o is accepted: %s", (rule, value, accepted) => {
    expect(issuesOf({ field: value }, { fields: { field: rule } })).toEqual(
      accepted ? [] : ["INVALID_FIELD_VALUE field"]
    );
  });

  it("names every structural problem with its path", () => {
    const schema: UnsafeOperationSchema = {
      fields: { a: { kind: "object" }, must: { kind: "string", required: true } },
      maxDepth: 2,
      maxArrayLength: 2,
      maxStringLength: 3,
    };
    const payload = { a: { deep: { more: 1 }, list: [1, 2, 3], text: "long" }, extra: 1 };
    expect(issuesOf(payload, schema)).toEqual([
      "INPUT_TOO_DEEP $.a.deep.more",
      "ARRAY_TOO_LARGE $.a.list",
      "STRING_TOO_LARGE $.a.text",
      "UNKNOWN_FIELD extra",
      "REQUIRED_FIELD_MISSING must",
    ]);
    expect(issuesOf({ x: JSON.parse('{"__proto__":1}') }, { fields: {}, allowUnknownFields: true })).toEqual([
      "UNSAFE_KEY_DENIED $.x.__proto__",
    ]);
    for (const notAnObject of [null, [], "text"]) {
      expect(issuesOf(notAnObject, schema)).toEqual(["INPUT_OBJECT_REQUIRED $"]);
    }
  });

  it("requires a reason, a key and a source for a change", () => {
    const provenance = { reason: " fix ", idempotencyKey: "k", sourceType: "voucher", sourceId: "9" };
    expect(requireMutationProvenance(provenance)).toEqual({ ...provenance, reason: "fix" });
    expect(() =>
      requireMutationProvenance({ reason: 1, idempotencyKey: null, sourceType: " ", sourceId: undefined })
    ).toThrow(
      expect.objectContaining({
        issues: ["reason", "idempotencyKey", "sourceType", "sourceId"].map((path) => ({
          code: "REQUIRED_FIELD_MISSING",
          path,
        })),
      })
    );
  });
});

describe("request trace context", () => {
  it("is private to the request and ignores updates outside one", () => {
    updateTraceContext({ companyId: 1 });
    expect(getTraceContext()).toBeUndefined();
    const given = { requestId: "r1" };
    runWithTraceContext(given, () => {
      updateTraceContext({ companyId: 7 });
      expect(getTraceContext()).toEqual({ requestId: "r1", companyId: 7 });
    });
    expect(given).toEqual({ requestId: "r1" });
  });

  it.each([
    ["/x", "/:id", "/api/sales/", "/api/sales/:id"],
    ["/x", "list", "/api/sales", "/api/sales/list"],
    ["/x", "/api/factory/bales", "/api/factory", "/api/factory/bales"],
    ["/x", "/admin/users", "/admin", "/admin/users"],
    ["/x", "/admin", "/admin", "/admin"],
    ["/x", "/health", "/", "/health"],
    ["/api/containers/MSKU1234567/lines/42", undefined, "", "/api/containers/:reference/lines/:id"],
    ["/api/files/3f2504e0-4f89-11d3-9a0c-0305e82c3301", undefined, "", "/api/files/:id"],
  ])("labels %s with route %s under %s as %s", (path, route, base, expected) => {
    expect(normaliseRouteTemplate(path, route, base)).toBe(expected);
  });

  it("reports how long a step took and whether it failed", async () => {
    const seen: Array<{ name: string; failed: boolean }> = [];
    const note = ({ name, failed }: { name: string; failed: boolean }) => seen.push({ name, failed });
    await expect(withTraceSpan("n".repeat(130), async () => 5, note)).resolves.toBe(5);
    await expect(withTraceSpan("bad", () => Promise.reject(new Error("no")), note)).rejects.toThrow("no");
    await expect(withTraceSpan("quiet", async () => 6)).resolves.toBe(6);
    expect(seen).toEqual([
      { name: "n".repeat(120), failed: false },
      { name: "bad", failed: true },
    ]);
  });
});
