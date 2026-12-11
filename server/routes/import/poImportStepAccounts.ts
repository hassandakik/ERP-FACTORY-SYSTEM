// Extracted from ./poImportStep.ts
import type { Request } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { purchaseOrders } from "@shared/schema";
import { eq, and, like } from "drizzle-orm";
import type { PoImportPreviewItem, PreviewContainerParse } from "./po-import-preview";

/** PO grouping (with a generated PO number for blank rows), ledger accounts and container charges. */
export async function poImportStepAccounts({
  req,
  containerPreview,
}: {
  req: Request;
  containerPreview: PreviewContainerParse["container"];
}) {
  // Group items by PO
  const poGroups = containerPreview.items.reduce<Record<string, PoImportPreviewItem[]>>((acc, item) => {
    if (!acc[item.poNumber]) {
      acc[item.poNumber] = [];
    }
    acc[item.poNumber].push(item);
    return acc;
  }, {});

  // Auto-generate a PO number if the Excel PO Number column was blank
  if (poGroups[""]) {
    const year = new Date().getFullYear();
    const prefix = `PO-${year}-`;
    const companyId = req.session.currentCompanyId!;
    const existingPoRows = await db
      .select({ poNumber: purchaseOrders.poNumber })
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.companyId, companyId), like(purchaseOrders.poNumber, `${prefix}%`)));
    let maxSeq = 0;
    for (const { poNumber: pn } of existingPoRows) {
      const n = parseInt(pn.slice(prefix.length), 10);
      if (!isNaN(n) && n > maxSeq) maxSeq = n;
    }
    const generatedPoNumber = `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
    poGroups[generatedPoNumber] = poGroups[""];
    delete poGroups[""];
  }

  // Get fresh stock items data for barcode lookup during import
  const freshStockItems = await storage.getAllStockItems(req.session.currentCompanyId!);

  // Get or create "Purchases" ledger account for double-entry bookkeeping
  let purchasesAccount = await storage.getLedgerAccountByCode("PURCHASES", req.session.currentCompanyId!);
  if (!purchasesAccount) {
    // Create default Purchases account if it doesn't exist
    purchasesAccount = await storage.createLedgerAccount({
      companyId: req.session.currentCompanyId!,
      code: "PURCHASES",
      name: "Purchases",
      accountType: "Expense",
      openingBalance: "0",
      openingBalanceSide: "Dr",
      active: true,
    });
  }

  // Get or create "Import Charges" ledger account for container charges
  const importChargesAccount = await storage.getLedgerAccountByCode("IMPORT_CHARGES", req.session.currentCompanyId!);
  if (!importChargesAccount) {
    await storage.createLedgerAccount({
      companyId: req.session.currentCompanyId!,
      code: "IMPORT_CHARGES",
      name: "Import Charges",
      accountType: "Expense",
      openingBalance: "0",
      openingBalanceSide: "Dr",
      active: true,
    });
  }

  // Get charges for this container
  const charges = containerPreview.charges;

  // Container-level charges
  const containerFreight = charges.freight || 0;
  const containerSurcharge = charges.surcharge || 0;
  const containerFumigation = charges.fumigation || 0;
  const containerDocumentCharges = charges.documentCharges || 0;
  const containerDiscount = charges.discount || 0;

  return {
    poGroups,
    freshStockItems,
    purchasesAccount,
    charges,
    containerFreight,
    containerSurcharge,
    containerFumigation,
    containerDocumentCharges,
    containerDiscount,
  };
}
