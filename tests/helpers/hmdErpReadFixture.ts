import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "../../server/db";
import {
  vouchers,
  accountingPostingRequests,
  voucherEntries,
  salesItems,
  stockAdjustmentItems,
  stockTransferItems,
  stockTransferVouchers,
  stockAdjustmentVouchers,
  companies,
  userCompanyRoles,
  customers,
  suppliers,
  ledgerAccounts,
  stockItems,
  stockGroups,
  locations,
  inventory,
  stockItemCodeAliases,
  containers,
  purchaseOrders,
  poLineItems,
  roleFeaturePermissions,
  userLocations,
  bankAccounts,
  supplierProformas,
  exchangeRates,
} from "@shared/schema";
import manifest from "../../server/services/hmdConnector/hmd-isolated-erp-reads.json";

export async function erpReadFixture(employee: string, admin: string, foreign: number) {
  const suffix = randomUUID();
  const [{ id: companyId }] = await db
    .insert(companies)
    .values({ name: "Synthetic ERP", code: suffix, companyType: "erp" })
    .returning();
  await db.insert(userCompanyRoles).values([employee, admin].map((userId) => ({ userId, companyId, role: "Admin" })));
  const [{ id: locationId }] = await db
    .insert(locations)
    .values({ companyId, code: suffix, name: "Local" })
    .returning();
  const [{ id: stockGroupId }] = await db
    .insert(stockGroups)
    .values({ companyId, code: "GR", name: "Group" })
    .returning();
  const [{ id: stockItemId }] = await db
    .insert(stockItems)
    .values({ companyId, stockGroupId, code: "ABC", name: "Article", uom: "EA" })
    .returning();
  await db.insert(stockItemCodeAliases).values({ companyId, stockItemId, aliasCode: "OLD" });
  await db.insert(inventory).values({ companyId, stockItemId, locationId, quantity: "42.125" });
  await db.insert(customers).values({ companyId, code: "C", legalName: "Customer", phone: "private" });
  const [{ id: supplierId }, { id: otherId }] = await db
    .insert(suppliers)
    .values([
      { companyId, code: "S1", legalName: "Local % Supplier", email: "test@example.invalid" },
      { companyId: foreign, code: "S2", legalName: "Outside", email: "other@example.invalid" },
      { companyId, code: "S3", legalName: "Local Two", email: "two@example.invalid" },
      { companyId, code: "S4", legalName: "Retired", email: "gone@example.invalid", active: false },
    ])
    .returning();
  await db.insert(supplierProformas).values({ companyId, supplierId, reference: "Synthetic" });
  await db
    .insert(bankAccounts)
    .values({ companyId, code: suffix, name: "Bank", bankName: "Bank", accountNumber: "private" });
  await db
    .insert(exchangeRates)
    .values({ companyId, fromCurrency: "USD", toCurrency: "CDF", rate: "2200.123456", effectiveDate: "2026-10-01" });
  const [{ id: containerId }] = await db
    .insert(containers)
    .values({ companyId, supplierId, containerNumber: suffix, importDate: "2026-10-01" })
    .returning();
  const [{ id: poId }] = await db
    .insert(purchaseOrders)
    .values({ companyId, supplierId, containerId, poNumber: "Order" })
    .returning();
  await db
    .insert(poLineItems)
    .values({ poId, stockItemId, itemName: "Article", quantity: "2.000", rate: "3.00", lineTotal: "6.00" });
  const [, , visible] = await db
    .insert(ledgerAccounts)
    .values([
      { companyId, code: "AM-TO-8", name: "Clearing", accountType: "Asset" },
      { companyId, code: "H", name: "Hidden", accountType: "Asset", isHidden: true },
      { companyId, code: "OK", name: "Visible", accountType: "Asset" },
    ])
    .returning();
  const [other] = await db
    .insert(locations)
    .values({ companyId, code: "B-" + suffix, name: "Destination" })
    .returning();
  const [transfer, adjustment, sale] = await db
    .insert(vouchers)
    .values(
      ["Stock Transfer", "Production", "Sales", "Journal"].map((voucherType, index) => ({
        companyId,
        locationId,
        voucherType,
        optional: index === 3,
        voucherDate: "2026-10-01",
        effectiveDate: "2026-10-01",
        voucherNumber: suffix + "-" + index,
        totalAmount: "15.25",
        sourceModule: "ERP",
      }))
    )
    .returning();
  const ledgerAccountId = visible.id,
    voucherId = sale.id;
  const evidence = {
    companyId,
    voucherId,
    transactionCurrency: "CDF",
    historicalExchangeRate: "2200.0000000000",
    rateConvention: "TRANSACTION_PER_BASE",
  };
  await db.insert(voucherEntries).values([
    {
      ...evidence,
      ledgerAccountId,
      debitAmount: "15.25",
      creditAmount: "0.00",
      baseDebitAmount: "15.250000",
      baseCreditAmount: "0.000000",
      transactionDebitAmount: "33550.000000",
      transactionCreditAmount: "0.000000",
    },
    {
      ...evidence,
      supplierId,
      creditAmount: "15.25",
      debitAmount: "0.00",
      baseCreditAmount: "15.250000",
      baseDebitAmount: "0.000000",
      transactionCreditAmount: "33550.000000",
      transactionDebitAmount: "0.000000",
    },
  ]);
  const [{ id: transferId }] = await db
    .insert(stockTransferVouchers)
    .values({
      voucherId: transfer.id,
      sourceLocationId: locationId,
      destinationLocationId: other.id,
      inventoryApplied: true,
    })
    .returning();
  const [{ id: adjustmentId }] = await db
    .insert(stockAdjustmentVouchers)
    .values({ voucherId: adjustment.id, locationId, adjustmentType: "Production" })
    .returning();
  const line = { stockItemId, quantity: "1.250", rate: "2.00", totalAmount: "2.50" };
  await db.insert(stockTransferItems).values({ ...line, transferId });
  await db.insert(stockAdjustmentItems).values({ ...line, adjustmentId });
  await db.insert(salesItems).values({
    voucherId,
    stockItemId,
    quantity: "1.000",
    sellingPrice: "15.25",
    costPrice: "2.00",
    totalSales: "15.25",
    totalCost: "2.00",
    profit: "13.25",
  });
  const roleScope = and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, employee));
  const journal = ["phase8.accounting.journal_post.preview", "phase8.accounting.journal_post.post"];
  const grants = [
    { companyId, employeeId: admin, operations: journal, approve: true, manageEnrollment: true },
    { companyId, employeeId: employee, operations: [...journal, ...manifest.bindings.map((b) => "phase5." + b.name)] },
  ];
  async function exercise(
    call: (
      name: string,
      args: object,
      status: number
    ) => Promise<{
      body: {
        result?: {
          isError: boolean;
          structuredContent: { data?: { rows: { recordId: string; data: object }[]; hasMore: boolean } };
        };
      };
    }>,
    restart: () => Promise<void>
  ) {
    const query = async (key: string, filters: object = {}, offset = 0, limit = 5, status = 200) => {
      const r = await call("hmd_erp_" + key, { companyId, input: { limit, offset, filters } }, status);
      return r.body.result?.structuredContent.data;
    };
    const results = new Map<string, NonNullable<Awaited<ReturnType<typeof query>>>>();
    for (const b of manifest.bindings) {
      const filters = b.parent
        ? {
            [b.parent]: (
              {
                stockGroupId,
                transferId,
                adjustmentId,
                stockItemId,
                locationId,
                poId,
                supplierId,
                containerId,
                ledgerAccountId,
                voucherId,
                date: "2026-10-01",
              } as Record<string, number | string>
            )[b.parent],
          }
        : {};
      const page = await query(b.name.slice("hmd_erp_".length), filters);
      if (!page) throw Error("No read result for " + b.name);
      results.set(b.name.slice("hmd_erp_".length), page);
      expect(page.rows.length, b.name).toBeGreaterThan(0);
      for (const row of page.rows) expect(Object.keys(row.data).sort()).toEqual([...b.fields].sort());
    }
    expect(results.get("group_articles_export")?.rows).toEqual(results.get("group_articles")?.rows);
    // Exercise durable grants across a host restart before the negative cases.
    await restart();
    expect((await query("group_articles", { stockGroupId: 2147483647 }))?.rows).toEqual([]);
    expect((await query("item_aliases", { stockItemId: 2147483647 }))?.rows).toEqual([]);
    expect((await query("suppliers", { search: "%" }))?.rows).toEqual([
      { recordId: String(supplierId), data: { name: "Local % Supplier", code: "S1" } },
    ]);
    expect((await query("suppliers", { id: otherId }))?.rows).toEqual([]);
    expect((await query("suppliers", {}, 0, 1))?.hasMore).toBe(true);
    expect((await query("suppliers", {}, 1, 1))?.rows[0].data).toMatchObject({ code: "S3" });
    expect(await query("accounts", {}, 0, 1)).toMatchObject({ hasMore: false, rows: [{ data: { code: "OK" } }] });
    expect(results.get("inventory")?.rows[0].data).toMatchObject({ quantity: "42.125" });
    expect((await query("supplier_orders", { supplierId: otherId }))?.rows).toEqual([]);
    expect((await query("container_lines", { containerId: 2147483647 }))?.rows).toEqual([]);
    for (const key of ["item_purchases", "item_sales", "item_transfers", "item_adjustments"]) {
      expect((await query(key, { stockItemId: 2147483647 }))?.rows).toEqual([]);
      expect(results.get(key)?.rows[0].data).toMatchObject({ stockItemId });
    }
    expect(results.get("item_inventory_export")?.rows).toEqual(results.get("inventory")?.rows);
    expect(results.get("sale_lines")?.rows[0].data).toMatchObject({ voucherId, stockItemId, quantity: "1.000" });
    expect(results.get("transfer_lines")?.rows[0].data).toMatchObject({
      transferId,
      sourceLocationId: locationId,
      destinationLocationId: other.id,
      quantity: "1.250",
    });
    expect(results.get("adjustment_lines_export")?.rows[0].data).toMatchObject({
      adjustmentId,
      locationId,
      quantity: "1.250",
    });
    expect((await query("sale_lines", { voucherId: transfer.id }))?.rows).toEqual([]);
    expect(await query("transfer_lines", {}, 0, 5, 400)).toBeUndefined();
    expect(results.get("rates")?.rows[0].data).toMatchObject({ rate: "2200.123456" });
    expect(results.get("vouchers")?.rows).toHaveLength(3);
    expect(results.get("optional")?.rows).toMatchObject([{ data: { type: "Journal" } }]);
    expect(results.get("sales_export")?.rows).toMatchObject([{ data: { type: "Sales", total: "15.25" } }]);
    expect(results.get("transfers")?.rows).toMatchObject([
      { data: { applied: true, sourceLocationId: locationId, destinationLocationId: other.id } },
    ]);
    expect(results.get("ledger")?.rows).toMatchObject([
      { data: { currency: "CDF", baseDebit: "15.250000", transactionDebit: "33550.000000", rate: "2200.0000000000" } },
    ]);
    expect(results.get("journal")?.rows).toHaveLength(2);
    expect((await query("daybook", { date: "2026-10-02" }))?.rows).toHaveLength(0);
    expect(await query("daybook", { date: "2026-02-30" })).toBeUndefined();
    expect(await query("inventory", {}, 0, 5, 400)).toBeUndefined();
    expect(await query("suppliers", { companyId: foreign }, 0, 5, 400)).toBeUndefined();
    await db.update(userCompanyRoles).set({ role: "Manager" }).where(roleScope);
    await db
      .insert(roleFeaturePermissions)
      .values({ companyId, role: "Manager", featureKey: "exp_excel", enabled: false });
    expect(await query("stock_export")).toBeUndefined();
    expect(await query("item_inventory_export", { stockItemId })).toBeUndefined();
    expect(await query("stock")).toBeDefined();
    await db
      .insert(roleFeaturePermissions)
      .values({ companyId, role: "Manager", featureKey: "page_stock_items", enabled: false });
    expect(await query("stock")).toBeUndefined();
    expect(await query("sale_lines", { voucherId })).toBeUndefined();
    await db.insert(userLocations).values({ companyId, userId: employee, locationId });
    expect(await query("suppliers")).toBeUndefined();
    await db.delete(userLocations).where(eq(userLocations.companyId, companyId));
    await db.update(userCompanyRoles).set({ role: "Admin" }).where(roleScope);
  }
  async function dispose() {
    await db.delete(poLineItems).where(eq(poLineItems.poId, poId));
    await db.delete(suppliers).where(eq(suppliers.id, otherId));
    await db.delete(stockTransferItems).where(eq(stockTransferItems.transferId, transferId));
    await db.delete(stockTransferVouchers).where(eq(stockTransferVouchers.voucherId, transfer.id));
    await db.delete(stockAdjustmentVouchers).where(eq(stockAdjustmentVouchers.voucherId, adjustment.id));
    await db.delete(accountingPostingRequests).where(eq(accountingPostingRequests.companyId, companyId));
    await db.delete(vouchers).where(eq(vouchers.companyId, companyId));
    await db.delete(purchaseOrders).where(eq(purchaseOrders.companyId, companyId));
    await db.delete(containers).where(eq(containers.companyId, companyId));
    await db.delete(supplierProformas).where(eq(supplierProformas.companyId, companyId));
    await db.delete(suppliers).where(eq(suppliers.companyId, companyId));
    await db.delete(customers).where(eq(customers.companyId, companyId));
    await db.delete(exchangeRates).where(eq(exchangeRates.companyId, companyId));
    await db.delete(bankAccounts).where(eq(bankAccounts.companyId, companyId));
    await db.delete(ledgerAccounts).where(eq(ledgerAccounts.companyId, companyId));
    await db.delete(userLocations).where(eq(userLocations.companyId, companyId));
    await db.delete(inventory).where(eq(inventory.companyId, companyId));
    await db.delete(stockItemCodeAliases).where(eq(stockItemCodeAliases.companyId, companyId));
    await db.delete(locations).where(eq(locations.companyId, companyId));
    await db.delete(stockItems).where(eq(stockItems.companyId, companyId));
    await db.delete(stockGroups).where(eq(stockGroups.companyId, companyId));
    await db.delete(roleFeaturePermissions).where(eq(roleFeaturePermissions.companyId, companyId));
    await db.delete(userCompanyRoles).where(eq(userCompanyRoles.companyId, companyId));
    await db.delete(companies).where(eq(companies.id, companyId));
  }
  async function journalInput() {
    const [cash, expense] = await db
      .insert(ledgerAccounts)
      .values([
        { companyId, code: "CASH", name: "HMD cash", accountType: "Cash", openingBalanceSide: "Dr" },
        { companyId, code: "EXP", name: "HMD expense", accountType: "Expense", openingBalanceSide: "Dr" },
      ])
      .returning();
    return {
      businessDate: new Date().toISOString().slice(0, 10),
      currency: "USD",
      clientReference: "journal-" + suffix,
      reason: "Synthetic ERP journal",
      lines: [
        { targetKind: "ledger", targetId: cash.id, side: "debit", amount: "10.00", narration: "Cash" },
        { targetKind: "ledger", targetId: expense.id, side: "credit", amount: "10.00", narration: "Expense" },
      ],
    };
  }
  async function checkJournal() {
    const posted = await db
      .select()
      .from(accountingPostingRequests)
      .where(eq(accountingPostingRequests.companyId, companyId));
    expect(posted).toHaveLength(1);
    const entries = await db.select().from(voucherEntries).where(eq(voucherEntries.voucherId, posted[0].voucherId));
    expect(entries).toHaveLength(2);
    expect(entries.map((line) => line.debitAmount).sort()).toEqual(["0.00", "10.00"]);
    expect(entries.map((line) => line.creditAmount).sort()).toEqual(["0.00", "10.00"]);
  }
  return { grants, exercise, dispose, companyId, journalInput, checkJournal };
}
