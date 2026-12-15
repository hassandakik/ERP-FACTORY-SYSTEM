// Extracted from ./po-import.ts: a stage of the purchase-order import handler.
import { storage } from "../../storage";
import type { Container } from "@shared/schema";
import { convertZmwContainerPreview, splitNativeCharges } from "./poImportZambia";
import { reserveFactoryTripPoReceipt, canonicalFactoryTripPayloadFingerprint } from "./factoryDispatchPoImportReceipt";
import type { Request, Response } from "express";
import { allocatePoCharges } from "./poChargeAllocation";
import { poImportStepValidation } from "./poImportStepValidation";
import { poImportStepAccounts } from "./poImportStepAccounts";
import {
  purchasingEnrollment,
  PropertiesPurchasingRequired,
} from "../../services/intercompany/propertiesPurchasingPolicy";
import { importVerifiedFactoryPurchase } from "../../services/intercompany/import-verified-factory-purchase/importVerifiedFactoryPurchase";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { defined } from "@shared/defined";

type PoImportStepResult = Awaited<ReturnType<typeof poImportStep>>;

export async function poImportStep({ req, res }: { req: Request; res: Response }) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  }

  const {
    fileHash,
    fileName,
    containerNumber,
    supplierId,
    importDate,
    preview,
    freightPaidBy,
    freightParentAccountId,
  } = req.body;

  const resolvedFreightPaidBy: string = freightPaidBy || "supplier";
  const resolvedFreightParentAccountId: number | null = freightParentAccountId ? Number(freightParentAccountId) : null;

  if (!fileHash || !containerNumber || !supplierId || !importDate || !preview) {
    return { done: true as const, value: res.status(400).json({ message: "Missing required fields" }) };
  }

  const currentCompanyId = companyId;
  const currentCompanyLink = await storage.getCompanyById(currentCompanyId);
  const enrollment = await purchasingEnrollment(currentCompanyId);
  // An enrolled verified Factory purchase posts to its LOCAL supplier, not
  // the new Properties parent. External containers use the linked importer.
  const parentCompanyId = enrollment ? null : (currentCompanyLink?.parentCompanyId ?? null);
  const isSubsidiary = parentCompanyId !== null;
  const companyType = currentCompanyLink?.companyType ?? null;
  const isSpCompany = companyType === "supplier_partner";
  const configuredIntercompanyCreditAccount =
    !enrollment && !isSpCompany ? await storage.getConfiguredIntercompanyCreditAccount(currentCompanyId) : undefined;
  const configuredIntercompanyCreditAccountId = configuredIntercompanyCreditAccount?.id ?? null;

  // Validate parent freight account when freightPaidBy=parent
  if (resolvedFreightPaidBy === "parent" && !resolvedFreightParentAccountId) {
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: "A parent freight account must be selected when freight is paid by parent company" }),
    };
  }

  const validated = await poImportStepValidation({
    req,
    res,
    currentCompanyId,
    currentCompanyLink,
    supplierId,
    preview,
    containerNumber,
  });
  if (validated.done) return validated;
  const { supplier, containerPreview, factoryTripCheck } = validated;
  if (enrollment) {
    if (!factoryTripCheck.identity || !supplier || !req.session.userId) throw new PropertiesPurchasingRequired();
    const result = await importVerifiedFactoryPurchase({
      erpCompanyId: currentCompanyId,
      userId: req.session.userId,
      username: req.session.username ?? "unknown",
      identity: factoryTripCheck.identity,
      supplier,
      container: containerPreview,
      freightPaidBy: resolvedFreightPaidBy,
      freightParentAccountId: resolvedFreightParentAccountId,
      resolvedItems: factoryTripCheck.resolvedItems,
      supplierId: supplier.id,
      fileHash,
      fileName,
      importDate,
    });
    // The transaction has committed before either notification or success response.
    notifyErpCommitted(
      "ERP_PURCHASE_ORDER_IMPORTED",
      currentCompanyId,
      "container",
      result.containerId,
      req.session.userId,
      result.containerNumber,
      "Verified Factory purchase order imported"
    );
    return { done: true as const, value: res.json(result) };
  }

  // Historical ZMW is converted once before container, subsidiary voucher,
  // parent credit or stock writes (409 for a mixed-currency container).
  // Original Kwacha money is preserved on each line and each PO.
  const zambiaNative = await convertZmwContainerPreview(containerPreview, {
    companyId: currentCompanyId,
    date: importDate,
    exchangeRate: req.body.exchangeRate,
  });

  // Check idempotency
  const existingImport = await storage.getImportLogByHash(fileHash);
  if (existingImport) {
    return { done: true as const, value: res.status(400).json({ message: "This file has already been imported" }) };
  }

  // A container number that already exists is only a hard block if it already has
  // real financial data attached (PO, charges, or a sale) or belongs to another
  // company, or has moved past OTW (offloaded/sold). A container manually typed in
  // on the tracking page ahead of the invoice (still OTW, no PO/charges/sale yet) is
  // a placeholder — merge the imported PO/line items into that existing record
  // instead of creating a duplicate or blocking.
  const existingContainerCheck = await storage.getContainerByNumber(containerNumber);
  // This includes empty OTW placeholders: a Factory trip has an immutable
  // globally unique container identity and must not attach to another
  // manually-created tracking placeholder.
  if (factoryTripCheck.identity && existingContainerCheck) {
    return {
      done: true as const,
      value: res.status(409).json({
        code: "FD_PO_CONTAINER_ALREADY_EXISTS",
        message:
          "This Factory dispatch trip's ERP container already exists. Inspect that container before posting another PO.",
      }),
    };
  }
  // Reserve before the first ERP purchase/container/voucher write. The
  // unique origin index prevents concurrent imports, renamed files, or
  // edited rates from creating another supplier liability for this truck.
  // A failed downstream legacy import leaves a PENDING_REVIEW receipt;
  // never auto-retry a possibly partially posted purchase.
  const factoryTripReceiptId = factoryTripCheck.identity
    ? await reserveFactoryTripPoReceipt(
        {
          companyId: currentCompanyId,
          supplierId,
          supplierCode: defined(supplier, "validated PO supplier").code,
          identity: factoryTripCheck.identity,
          fileHash,
          fileName,
          amount: defined(factoryTripCheck.supplierTotal, "validated factory trip supplier total"),
          userId: req.session.userId || String(req.session.username || "system"),
        },
        canonicalFactoryTripPayloadFingerprint(
          factoryTripCheck.identity,
          containerPreview,
          defined(supplier, "validated PO supplier").code
        )
      )
    : null;
  let container: Container;
  if (existingContainerCheck) {
    const blockedMessage = {
      message: `Container "${containerNumber}" already exists in the system. Each container number can only be imported once.`,
    };
    if (existingContainerCheck.companyId !== companyId) {
      return { done: true as const, value: res.status(400).json(blockedMessage) };
    }
    if (existingContainerCheck.status !== "OTW") {
      return { done: true as const, value: res.status(400).json(blockedMessage) };
    }
    const [existingPOs, existingCharges, existingSale] = await Promise.all([
      storage.getPurchaseOrdersByContainer(existingContainerCheck.id),
      storage.getChargesByContainer(existingContainerCheck.id),
      storage.getContainerSaleByContainerId(existingContainerCheck.id, existingContainerCheck.companyId),
    ]);
    if (existingPOs.length > 0 || existingCharges.length > 0 || existingSale) {
      return { done: true as const, value: res.status(400).json(blockedMessage) };
    }
    // Merge into the existing placeholder container, preserving its tracking fields
    // (shopName, eta, transporter, etc.) that may have been filled in manually.
    container = await storage.updateContainer(existingContainerCheck.id, {
      supplierId,
      status: "OTW",
      importDate,
      itemsTotal: containerPreview.itemsTotal.toString(),
      chargesTotal: containerPreview.chargesTotal.toString(),
      grandTotal: containerPreview.grandTotal.toString(),
    });
  } else {
    container = await storage.createContainer({
      companyId,
      containerNumber,
      supplierId,
      status: "OTW",
      importDate,
      itemsTotal: containerPreview.itemsTotal.toString(),
      chargesTotal: containerPreview.chargesTotal.toString(),
      grandTotal: containerPreview.grandTotal.toString(),
    });
  }

  const {
    poGroups,
    freshStockItems,
    purchasesAccount,
    charges,
    containerFreight,
    containerSurcharge,
    containerFumigation,
    containerDocumentCharges,
    containerDiscount,
  } = await poImportStepAccounts({ req, containerPreview });

  return {
    done: false as const,
    fileHash,
    fileName,
    containerNumber,
    supplierId,
    importDate,
    resolvedFreightPaidBy,
    resolvedFreightParentAccountId,
    currentCompanyId,
    currentCompanyLink,
    parentCompanyId,
    isSubsidiary,
    companyType,
    isSpCompany,
    configuredIntercompanyCreditAccountId,
    supplier,
    containerPreview,
    factoryTripCheck,
    zambiaNative,
    factoryTripReceiptId,
    container,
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

export function poImportChargePlan({ s1 }: { s1: Extract<PoImportStepResult, { done: false }> }) {
  const {
    charges,
    containerFreight,
    containerSurcharge,
    containerFumigation,
    containerDocumentCharges,
    containerDiscount,
    poGroups,
    zambiaNative,
    resolvedFreightPaidBy,
  } = s1;
  const containerOtherCharges = charges.otherCharges || 0;
  const hasAnyCharges =
    containerFreight > 0 ||
    containerSurcharge > 0 ||
    containerFumigation > 0 ||
    containerDocumentCharges > 0 ||
    containerDiscount > 0 ||
    containerOtherCharges > 0;

  // Split each container charge across the POs by item value, exact to the cent.
  const poEntries = Object.entries(poGroups);
  // Native and base charge splits share the PO grouping, but never mix units.
  const nativeChargeSplits = splitNativeCharges(zambiaNative, poEntries, resolvedFreightPaidBy === "parent");
  const chargeSplits = allocatePoCharges(
    poEntries.map(([, items]) => items.map((item) => item.lineTotal)),
    {
      freight: containerFreight,
      surcharge: containerSurcharge,
      fumigation: containerFumigation,
      documentCharges: containerDocumentCharges,
      discount: containerDiscount,
      otherCharges: containerOtherCharges,
    },
    resolvedFreightPaidBy === "parent"
  );

  return { hasAnyCharges, poEntries, nativeChargeSplits, chargeSplits };
}
