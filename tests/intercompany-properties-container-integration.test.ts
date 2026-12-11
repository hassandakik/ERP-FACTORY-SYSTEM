import { describe, expect, it } from "vitest";
import { mayReceiveFromProperties } from "../server/services/intercompany/receivingAccess";

const pair = { sourceCompanyId: 10, destinationCompanyId: 20 };
const actor = (companyId: number, actorRole: string) => ({
  initiatingCompanyId: companyId,
  actorUserId: "test-user",
  actorRole,
});

// The workflow itself is exercised in tests/ui/properties-container-intercompany-workflow.test.tsx,
// tests/intercompany-routes-http-coverage.test.ts and tests/intercompany-receipt-coverage.test.ts.
describe("Phase 5 Properties container workflow", () => {
  it("allows Properties initiation only when the actor has source rights and destination ERP edit membership", () => {
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "properties", "erp", "Owner")).toBe(true);
    expect(mayReceiveFromProperties(pair, actor(10, "Developer"), "properties", "erp", "Admin")).toBe(true);
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "properties", "erp", "Developer")).toBe(true);
  });
  it.each(["View Only", "Tester", "Create Only", "Admin", "Worker"])(
    "denies Properties role %s without cross-company receipt approval",
    (role) => {
      expect(mayReceiveFromProperties(pair, actor(10, role), "properties", "erp", "Owner")).toBe(false);
    }
  );
  it("denies guessed destination IDs and absent or insufficient destination ERP membership", () => {
    expect(mayReceiveFromProperties(pair, actor(30, "Owner"), "properties", "erp", "Owner")).toBe(false);
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "properties", "erp", null)).toBe(false);
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "properties", "erp", "View Only")).toBe(false);
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "properties", "erp", "Create Only")).toBe(false);
  });
  it("rejects source/destination company types that do not form a Properties-to-ERP pair", () => {
    expect(mayReceiveFromProperties(pair, actor(10, "Owner"), "erp", "erp", "Owner")).toBe(false);
    expect(mayReceiveFromProperties(pair, actor(10, "Developer"), "properties", "factory", "Owner")).toBe(false);
  });
});
