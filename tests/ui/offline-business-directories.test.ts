import { describe, expect, it } from "vitest";
import { parseSavedBusinessDirectory } from "@/pages/accounts/savedBusinessDirectories";
describe("safe business directories", () => {
  it("drops private and financial fields", () => {
    const read = {
      page: "/parties",
      label: "/api/suppliers",
      variants: [],
      cachedAt: 10,
      expiresAt: 100,
      body: JSON.stringify([
        {
          id: 1,
          companyId: 7,
          code: "SUP-1",
          legalName: "Supplier One",
          active: true,
          email: "private@example.com",
          phone: "123",
          taxId: "secret",
          openingBalance: "99",
        },
      ]),
    };
    expect(parseSavedBusinessDirectory(read, 20, "/api/suppliers", "/parties")?.rows[0]).toEqual({
      id: 1,
      code: "SUP-1",
      name: "Supplier One",
      active: true,
    });
  });
  it("fails closed on scope and variants", () => {
    const read = {
      page: "/parties",
      label: "/api/customers",
      variants: [],
      cachedAt: 10,
      expiresAt: 100,
      body: JSON.stringify([{ id: 2, code: "CUS-2", legalName: "Customer", active: true }]),
    };
    expect(parseSavedBusinessDirectory(read, 20, "/api/customers", "/parties")).not.toBeNull();
    expect(parseSavedBusinessDirectory({ ...read, page: "/accounts" }, 20, "/api/customers", "/parties")).toBeNull();
    expect(
      parseSavedBusinessDirectory({ ...read, variants: [["x", "y"]] }, 20, "/api/customers", "/parties")
    ).toBeNull();
  });
});
