// Extracted from ./poImportStep.ts: the enrolled verified-Factory purchase branch of the PO import.
import type { Request, Response } from "express";
import { PropertiesPurchasingRequired } from "../../services/intercompany/propertiesPurchasingPolicy";
import { importVerifiedFactoryPurchase } from "../../services/intercompany/import-verified-factory-purchase/importVerifiedFactoryPurchase";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import type { poImportStepValidation } from "./poImportStepValidation";

type VerifiedFactoryPurchaseInput = Parameters<typeof importVerifiedFactoryPurchase>[0];

/**
 * An enrolled verified Factory purchase posts to its LOCAL supplier through
 * the verified-purchase importer and answers the request itself; the caller
 * ends its step with the returned response.
 */
export async function importEnrolledFactoryPurchase({
  req,
  res,
  currentCompanyId,
  validated,
  purchase,
}: {
  req: Request;
  res: Response;
  currentCompanyId: number;
  validated: Pick<
    Extract<Awaited<ReturnType<typeof poImportStepValidation>>, { supplier: unknown }>,
    "supplier" | "containerPreview" | "factoryTripCheck"
  >;
  purchase: Pick<
    VerifiedFactoryPurchaseInput,
    "freightPaidBy" | "freightParentAccountId" | "fileHash" | "fileName" | "importDate"
  >;
}) {
  const { supplier, containerPreview, factoryTripCheck } = validated;
  if (!factoryTripCheck.identity || !supplier || !req.session.userId) throw new PropertiesPurchasingRequired();
  const result = await importVerifiedFactoryPurchase({
    erpCompanyId: currentCompanyId,
    userId: req.session.userId,
    username: req.session.username ?? "unknown",
    identity: factoryTripCheck.identity,
    supplier,
    container: containerPreview,
    freightPaidBy: purchase.freightPaidBy,
    freightParentAccountId: purchase.freightParentAccountId,
    resolvedItems: factoryTripCheck.resolvedItems,
    supplierId: supplier.id,
    fileHash: purchase.fileHash,
    fileName: purchase.fileName,
    importDate: purchase.importDate,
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
  return res.json(result);
}
