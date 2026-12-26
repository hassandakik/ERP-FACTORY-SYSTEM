import {
  bankAccounts,
  companies,
  containers,
  customers,
  exchangeRates,
  inventory,
  ledgerAccounts,
  locations,
  poLineItems,
  purchaseOrders,
  salesItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  stockGroups,
  stockItemCodeAliases,
  stockItems,
  stockTransferItems,
  stockTransferVouchers,
  supplierProformas,
  suppliers,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db } from "../../server/db";
import { isolatedDatabase } from "../../server/services/hmdConnector/isolatedHost";
import { SAMPLE_COMPANY } from "../../server/services/hmdConnector/staging/stagingAccounts";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Invented records only, written straight into a disposable database so every
// read-only tool has something to show. This is not a posting path, and neither
// the ERP server nor the running test service loads this file.

async function addStock(tx: Tx, companyId: number) {
  const [shop, store] = await tx
    .insert(locations)
    .values([
      { companyId, code: "SHOP", name: "Sample Shop" },
      { companyId, code: "STORE", name: "Sample Warehouse" },
    ])
    .returning({ id: locations.id });
  const [food, home] = await tx
    .insert(stockGroups)
    .values([
      { companyId, code: "FOOD", name: "Sample Food" },
      { companyId, code: "HOME", name: "Sample Household" },
    ])
    .returning({ id: stockGroups.id });
  const items = await tx
    .insert(stockItems)
    .values([
      { companyId, stockGroupId: food.id, code: "RICE-25", name: "Sample Rice 25 kg", uom: "BAG" },
      { companyId, stockGroupId: food.id, code: "OIL-5", name: "Sample Oil 5 L", uom: "EA" },
      { companyId, stockGroupId: home.id, code: "SOAP-12", name: "Sample Soap box of 12", uom: "BOX" },
    ])
    .returning({ id: stockItems.id });
  await tx.insert(stockItemCodeAliases).values({ companyId, stockItemId: items[0].id, aliasCode: "OLD-RICE" });
  await tx.insert(inventory).values(
    items.flatMap(({ id }, index) => [
      { companyId, stockItemId: id, locationId: shop.id, quantity: `${20 + index * 5}.000` },
      { companyId, stockItemId: id, locationId: store.id, quantity: `${200 + index * 50}.000` },
    ])
  );
  return { shopId: shop.id, storeId: store.id, riceId: items[0].id, oilId: items[1].id };
}
type Stock = Awaited<ReturnType<typeof addStock>>;

async function addPurchasing(tx: Tx, companyId: number, stock: Stock) {
  await tx.insert(customers).values([
    { companyId, code: "C-001", legalName: "Sample Customer One" },
    { companyId, code: "C-002", legalName: "Sample Customer Two" },
  ]);
  const [supplier] = await tx
    .insert(suppliers)
    .values([
      { companyId, code: "S-001", legalName: "Sample Supplier One", email: "one@example.invalid" },
      { companyId, code: "S-002", legalName: "Sample Supplier Two", email: "two@example.invalid" },
    ])
    .returning({ id: suppliers.id });
  const supplierId = supplier.id;
  await tx.insert(supplierProformas).values({ companyId, supplierId, reference: "SAMPLE-PF-1" });
  const [container] = await tx
    .insert(containers)
    .values({ companyId, supplierId, containerNumber: "TEST0000001", importDate: "2026-11-02" })
    .returning({ id: containers.id });
  const [order] = await tx
    .insert(purchaseOrders)
    .values({ companyId, supplierId, containerId: container.id, poNumber: "SAMPLE-PO-1" })
    .returning({ id: purchaseOrders.id });
  await tx.insert(poLineItems).values([
    {
      poId: order.id,
      stockItemId: stock.riceId,
      itemName: "Sample Rice 25 kg",
      quantity: "200.000",
      rate: "15.00",
      lineTotal: "3000.00",
    },
    {
      poId: order.id,
      stockItemId: stock.oilId,
      itemName: "Sample Oil 5 L",
      quantity: "250.000",
      rate: "6.00",
      lineTotal: "1500.00",
    },
  ]);
}

async function addAccounts(tx: Tx, companyId: number) {
  await tx
    .insert(bankAccounts)
    .values({ companyId, code: "BANK-1", name: "Sample Bank", bankName: "Sample Bank", accountNumber: "0000" });
  await tx
    .insert(exchangeRates)
    .values({ companyId, fromCurrency: "USD", toCurrency: "CDF", rate: "2200.000000", effectiveDate: "2026-11-01" });
  const [cash, sales] = await tx
    .insert(ledgerAccounts)
    .values([
      { companyId, code: "CASH", name: "Sample Cash", accountType: "Cash", openingBalanceSide: "Dr" },
      { companyId, code: "SALES", name: "Sample Sales", accountType: "Income", openingBalanceSide: "Cr" },
    ])
    .returning({ id: ledgerAccounts.id });
  return { cashId: cash.id, salesId: sales.id };
}

function sampleVoucher(companyId: number, locationId: number, voucherType: string, voucherNumber: string) {
  return {
    companyId,
    locationId,
    voucherType,
    voucherNumber,
    optional: voucherType === "Journal",
    voucherDate: "2026-11-10",
    effectiveDate: "2026-11-10",
    totalAmount: "100.00",
    sourceModule: "ERP",
  };
}

async function addSale(tx: Tx, companyId: number, voucherId: number, stock: Stock) {
  const { cashId, salesId } = await addAccounts(tx, companyId);
  const amounts = (debit: string, credit: string) => ({
    companyId,
    voucherId,
    transactionCurrency: "USD",
    historicalExchangeRate: "1.0000000000",
    rateConvention: "TRANSACTION_PER_BASE",
    debitAmount: debit,
    creditAmount: credit,
    baseDebitAmount: debit,
    baseCreditAmount: credit,
    transactionDebitAmount: debit,
    transactionCreditAmount: credit,
  });
  await tx.insert(voucherEntries).values([
    { ...amounts("100.00", "0.00"), ledgerAccountId: cashId },
    { ...amounts("0.00", "100.00"), ledgerAccountId: salesId },
  ]);
  await tx.insert(salesItems).values({
    voucherId,
    stockItemId: stock.riceId,
    quantity: "5.000",
    sellingPrice: "20.00",
    costPrice: "15.00",
    totalSales: "100.00",
    totalCost: "75.00",
    profit: "25.00",
  });
}

async function addSampleRecords(tx: Tx, companyId: number) {
  const stock = await addStock(tx, companyId);
  await addPurchasing(tx, companyId, stock);
  const [sale, transfer, production] = await tx
    .insert(vouchers)
    .values([
      sampleVoucher(companyId, stock.shopId, "Sales", "SAMPLE-SALE-1"),
      sampleVoucher(companyId, stock.storeId, "Stock Transfer", "SAMPLE-TRF-1"),
      sampleVoucher(companyId, stock.storeId, "Production", "SAMPLE-PRD-1"),
      sampleVoucher(companyId, stock.shopId, "Journal", "SAMPLE-OPT-1"),
    ])
    .returning({ id: vouchers.id });
  await addSale(tx, companyId, sale.id, stock);
  const line = { stockItemId: stock.riceId, quantity: "10.000", rate: "15.00", totalAmount: "150.00" };
  const [moved] = await tx
    .insert(stockTransferVouchers)
    .values({
      voucherId: transfer.id,
      sourceLocationId: stock.storeId,
      destinationLocationId: stock.shopId,
      inventoryApplied: true,
    })
    .returning({ id: stockTransferVouchers.id });
  await tx.insert(stockTransferItems).values({ ...line, transferId: moved.id });
  const [made] = await tx
    .insert(stockAdjustmentVouchers)
    .values({ voucherId: production.id, locationId: stock.storeId, adjustmentType: "Production" })
    .returning({ id: stockAdjustmentVouchers.id });
  await tx.insert(stockAdjustmentItems).values({ ...line, adjustmentId: made.id });
}

/**
 * Fills the empty database of the connector test service while its image is
 * built. It refuses any database that is not a disposable one on this machine,
 * and any that already holds a company.
 */
export async function addSampleCompany() {
  isolatedDatabase();
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: companies.id }).from(companies).limit(1);
    if (existing) throw new Error("The database is not empty");
    const [{ id }] = await tx
      .insert(companies)
      .values({ ...SAMPLE_COMPANY, companyType: "erp", baseCurrency: "USD" })
      .returning({ id: companies.id });
    await addSampleRecords(tx, id);
    return id;
  });
}
