import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const customers = source("server/routes/customers/customerService.ts");
const suppliers = source("server/routes/suppliers/supplierServiceHelpers.ts");
const retail = source("server/routes/pos/registerRetailCustomerRoutesStep1.ts");
const factory = source("server/routes/factory/customers-core/crud.ts");
const offlineCustomer = source("server/edge/phase9CustomerUpdateApply.ts");
const offlineSupplier = source("server/edge/phase9SupplierApply.ts");

describe("Phase 4 — shared party workflow boundaries", () => {
  it("enforces customer linked-ledger tenant ownership inside the shared transaction", () => {
    const sharedUpdate =
      customers.split("export async function updateCustomerTx(")[1]?.split("export const customerService")[0] ?? "";
    expect(sharedUpdate).toContain("parsed.ledgerAccountId");
    expect(sharedUpdate).toContain("eq(ledgerAccounts.companyId, companyId)");
    expect(sharedUpdate).toContain("Linked ledger account must belong to the customer company");
    expect(sharedUpdate.indexOf("eq(ledgerAccounts.companyId, companyId)")).toBeLessThan(
      sharedUpdate.indexOf("tx.update(customers)")
    );
  });

  it("protects supplier code and group ownership inside the shared transaction", () => {
    const sharedUpdate =
      suppliers
        .split("export async function updateSupplierTx(")[1]
        ?.split("export async function deleteSupplierTx")[0] ?? "";
    expect(sharedUpdate).toContain("eq(companyScopedSuppliers.companyId, companyId)");
    expect(sharedUpdate).toContain("Supplier code already exists in this company");
    expect(sharedUpdate).toContain("eq(stockGroups.companyId, companyId)");
    expect(sharedUpdate).toContain("Stock group not found");
    expect(sharedUpdate.indexOf("eq(stockGroups.companyId, companyId)")).toBeLessThan(
      sharedUpdate.indexOf("tx\n    .update(companyScopedSuppliers)")
    );
  });

  it("preserves canonical Retail and offline service entry points", () => {
    expect(retail).toContain("customerService.create(");
    expect(offlineCustomer).toContain("updateCustomerTx(tx,");
    expect(offlineSupplier).toContain("updateSupplierTx(txOf(client),");
  });

  it("tracks Factory direct mutation paths as a migration gate rather than silently altering accounting", () => {
    expect(factory).toContain('"/api/factory/customers"');
    expect(factory).toContain('"/api/factory/customers/:id"');
    // Direct writers stay until ledger creation, restore semantics and tenant
    // permission parity have been verified on a disposable database.
    expect(factory).toContain(".insert(customers)");
    expect(factory).toContain(".update(customers)");
  });
});
