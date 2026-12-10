/**
 * Writes in retail, rentals, access, documents and the other families that the
 * rule table now classifies arrive with topics instead of the topic-less
 * blanket form. The receiving tab must still refresh the screens those writes
 * change, and leave unrelated screens alone.
 */
import { afterEach, describe, expect, it } from "vitest";
import { classifyRealtimeWrite } from "@shared/realtimeInvalidation";
import {
  bandwidthScopeFor,
  mergePendingInvalidation,
  pendingInvalidation,
  queryMatchesPendingInvalidation,
  resetPendingInvalidation,
} from "@/hooks/queryMatchesPendingInvalidation";

afterEach(() => resetPendingInvalidation());

function receiveWrite(url: string): void {
  mergePendingInvalidation({ type: "invalidate", ...classifyRealtimeWrite(url, {}) });
}

const refreshes = (queryKey: unknown[]) => queryMatchesPendingInvalidation({ queryKey }, pendingInvalidation);

describe("realtime invalidation for rule-classified write families", () => {
  it.each([
    ["/api/retail/products/4", ["/api/retail/products", 3], ["/api/tickets", 3]],
    ["/api/properties/rental/payments", ["/api/erp/rental/contracts", 3], ["/api/retail/brands", 3]],
    ["/api/payroll/runs/9", ["/api/payroll/runs", 3], ["/api/files", 3]],
    ["/api/purchase-orders/2", ["/api/purchase-orders/2", 3], ["/api/tickets", 3]],
    ["/api/files/upload", ["/api/files", 3], ["/api/vouchers", 3]],
    ["/api/tickets/4/comments", ["/api/tickets/4", 3], ["/api/payroll/runs", 3]],
    ["/api/production-bales/scan", ["/api/production-bales", 3], ["/api/tickets", 3]],
  ])("a write to %s refreshes %j but not %j", (url, related, unrelated) => {
    receiveWrite(url);
    expect(pendingInvalidation.blanket).toBe(false);
    expect(refreshes(related)).toBe(true);
    expect(refreshes(unrelated)).toBe(false);
  });

  it("refreshes access reads and flushes every cached body after a permission change", () => {
    receiveWrite("/api/permissions-v2/role-rules");
    expect(refreshes(["/api/my-erp-pages", 3])).toBe(true);
    expect(refreshes(["/api/user/companies"])).toBe(true);
    expect(refreshes(["/api/vouchers", 3])).toBe(false);
    expect(bandwidthScopeFor(pendingInvalidation)).toBe("all");
  });

  it("still refetches everything after a cross-module maintenance job", () => {
    receiveWrite("/api/admin/rebuild-inventory");
    expect(pendingInvalidation.blanket).toBe(true);
  });
});
