import type { DbTransaction } from "../../../db";
import { resolveStoredFxRateOrThrow } from "../currencyConversion";
import { writeDaybookEntry } from "../helpers/factoryRecordHelpers";
import { factorySuppliers, factoryContainers, insertFactoryContainerSchema } from "@shared/schema";
import { eq } from "drizzle-orm";
import { postFactoryVoucherTx, type FactoryVoucherLine } from "../factory-voucher-posting/factoryVoucherPosting";
import { containerFreightFxRateToUsd } from "../factoryVoucherEntryAmounts";
import { syncContainerCommissionJournalTx } from "../containerCommissionJournal";
import { toMoney } from "../../../lib/money";
import { clientRequestId, emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

// The handler re-parses with the session companyId; the body never carries it.
// Every key the clients send is a factory_containers column in this schema,
// plus the browser fetch guard's retry identity.
export const createContainerInput = {
  query: emptyQuery,
  body: insertFactoryContainerSchema.omit({ companyId: true }).extend({ clientRequestId }).strict(),
} satisfies RequestSchemas;

function getVoucherType(freightPaidBy: string) {
  return freightPaidBy === "own" ? "Payment" : "Journal";
}

function formatWeight(kgForDesc: number) {
  return kgForDesc > 0 ? `${kgForDesc.toLocaleString()} kg` : null;
}

function getSupName(sup: { name: string }) {
  return sup?.name || "";
}

export async function createFactoryContainerTx(
  tx: DbTransaction,
  companyId: number,
  today: string,
  values: typeof factoryContainers.$inferInsert,
  importCostAccId: number
) {
  const [container] = await tx.insert(factoryContainers).values(values).returning();
  await syncContainerCommissionJournalTx(tx, companyId, container.id);

  let supplierNameForDesc = "";
  if (container.supplierId) {
    const [sup] = await tx
      .select({ name: factorySuppliers.name })
      .from(factorySuppliers)
      .where(eq(factorySuppliers.id, container.supplierId));
    supplierNameForDesc = getSupName(sup);
  }
  const kgForDesc = toMoney(container.totalKg).toNumber();
  const rateForDesc = toMoney(container.ratePerKg).toNumber();
  const ccyForDesc = container.currencyCode || "USD";
  const descParts = [
    container.containerNumber,
    supplierNameForDesc,
    formatWeight(kgForDesc),
    rateForDesc > 0 ? `${rateForDesc} ${ccyForDesc}/kg` : null,
  ].filter(Boolean);

  // Exact: 1000.5 kg at 0.35 is 350.175, kept as 350.18; the float product
  // 350.17499999999995 was kept as 350.17.
  const goodsValue = toMoney(container.ratePerKg).times(toMoney(container.totalKg));

  await writeDaybookEntry(tx, {
    companyId,
    txDate: container.arrivalDate || today,
    txType: "CONTAINER_IMPORT",
    referenceId: container.id,
    referenceTable: "factory_containers",
    description: descParts.join(" · "),
    currencyCode: ccyForDesc,
    amountCurrency: goodsValue.toNumber(),
    fxRateToUsd: resolveStoredFxRateOrThrow(ccyForDesc, container.fxRateToUsd, container.fxRateConfirmed),
  });

  // Double-entry: Goods value — Dr Factory Import Cost / Cr Supplier Payable.
  // Phase 22 (C): posted through the engine with the container's posting
  // identity (a replay returns this voucher); the FACTORY-IMPORT-{container}-
  // family number is read as its identity elsewhere, so it keeps the prefix
  // with a deterministic suffix (was Date.now()).
  const containerFx = resolveStoredFxRateOrThrow(
    container.currencyCode,
    container.fxRateToUsd,
    container.fxRateConfirmed
  );
  if (goodsValue.greaterThan(0) && container.supplierId) {
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: (generation) => `FACTORY-IMPORT-${container.id}-${generation}`,
      voucherDate: container.arrivalDate || today,
      description: `Goods import - container ${container.containerNumber}`,
      currency: container.currencyCode || "USD",
      fxRateToUsd: String(containerFx),
      source: { sourceType: "factory-container-import", sourceId: container.id, phase: "goods" },
      lines: [
        {
          ledgerAccountId: importCostAccId,
          debit: goodsValue,
          narration: `Goods import cost - container ${container.containerNumber}`,
        },
        {
          factorySupplierId: container.supplierId,
          credit: goodsValue,
          narration: `Goods payable to supplier - container ${container.containerNumber}`,
        },
      ],
    });
  }

  // Commission: posted above as FACTORY-COMM-{container} (Dr import cost /
  // Cr the commission payee). The factory supplier pages add the container's
  // commission from the container row and read only debit voucher lines as
  // payments, so the journal's credit line is not counted twice there.

  // Double-entry: Freight
  // If freightPaidBy='own': Dr Freight Expense / Cr own ledger account
  // If freightPaidBy='supplier' (default): Dr Freight Expense / Cr Supplier Payable
  const freightAmt = toMoney(container.freight);
  const freightCcy = container.freightCurrencyCode || container.currencyCode || "USD";
  const freightPaidBy = container.freightPaidBy || "supplier";
  const freightOwnAcctId = container.freightOwnAccountId ?? null;
  if (freightAmt.greaterThan(0) && container.freightAccountId) {
    const creditLine = freightCreditLine();
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherType: getVoucherType(freightPaidBy),
      voucherNumber: `FACTORY-FREIGHT-${container.id}`,
      voucherDate: container.arrivalDate || today,
      description: `Freight on container ${container.containerNumber}`,
      currency: freightCcy,
      // Factory freight FX rate (BASE_PER_TRANSACTION: USD per foreign unit)
      fxRateToUsd: String(containerFreightFxRateToUsd(container)),
      source: { sourceType: "factory-container-freight", sourceId: container.id, phase: "freight" },
      lines: [
        {
          ledgerAccountId: container.freightAccountId,
          debit: freightAmt,
          narration: `Freight expense - container ${container.containerNumber}`,
        },
        creditLine,
      ],
    });

    function freightCreditLine(): FactoryVoucherLine {
      if (freightPaidBy === "own" && freightOwnAcctId) {
        // Cr Own account (paid by company itself)
        return {
          ledgerAccountId: freightOwnAcctId,
          credit: freightAmt,
          narration: `Freight paid via own account - container ${container.containerNumber}`,
        };
      } else if (freightPaidBy === "supplier" && container.freightSupplierId) {
        // Cr Supplier Payable
        return {
          factorySupplierId: container.freightSupplierId,
          credit: freightAmt,
          narration: `Freight payable to supplier - container ${container.containerNumber}`,
        };
      } else {
        // A one-sided freight journal would leave the voucher unbalanced;
        // the container is not created (the transaction rolls back).
        throw new Error("Freight needs a purchase supplier or an own account to credit");
      }
    }
  }
  return container;
}
