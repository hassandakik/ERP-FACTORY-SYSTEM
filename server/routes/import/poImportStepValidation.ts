// Extracted from ./poImportStep.ts
import type { Request, Response } from "express";
import { storage } from "../../storage";
import { supplierService } from "../suppliers/supplierService";
import { collectPreviewItemErrors, findPreviewContainer } from "../../services/import/po-import-preview";
import { applyExplicitImportCurrency } from "./poImportCurrency";
import { validateFactoryDispatchPoImport } from "../../services/import/factoryDispatchPoImportGuard";
import { inspectFactoryTripPoReceipt } from "../../services/import/factoryDispatchPoImportReceipt";
import { getSessionCompanyId } from "../../lib/requestContext";

/** Server-side validation, mandatory before import: supplier, preview rows, Factory trip and currency. */
export async function poImportStepValidation({
  req,
  res,
  currentCompanyId,
  currentCompanyLink,
  supplierId,
  preview,
  containerNumber,
}: {
  req: Request;
  res: Response;
  currentCompanyId: number;
  currentCompanyLink: Parameters<typeof applyExplicitImportCurrency>[2];
  supplierId: number;
  preview: unknown;
  containerNumber: string;
}) {
  // SERVER-SIDE VALIDATION - Mandatory before import
  const validationErrors: string[] = [];

  // Supplier master data may be inherited from the explicitly linked parent
  // company, but the import records remain owned by the active company.
  const visibleSuppliers = await supplierService.list(currentCompanyId, "", true);
  const supplier = visibleSuppliers.find((s) => s.id === supplierId);
  if (!supplier) {
    validationErrors.push("Selected supplier not found");
  }

  // Get all stock items for validation
  const allStockItems = await storage.getAllStockItems(getSessionCompanyId(req));

  // Validate all items in the preview. The validation endpoint reports a
  // missing container as an error and stops; this one used to walk straight
  // into containerPreview.items and throw a TypeError mid-import, surfacing
  // as a 500 after partial work. Typing the payload made that visible.
  const parsedPreview = findPreviewContainer(preview, containerNumber);
  if (!parsedPreview) {
    return { done: true as const, value: res.status(400).json({ message: "Container data not found in preview" }) };
  }
  const containerPreview = parsedPreview.container;
  // Currency normalization follows successful structural validation, before any writes.
  // This endpoint writes these figures, so a payload that did not carry them
  // as readable numbers is refused rather than summed into NaN.
  for (const line of parsedPreview.linesWithUnreadableMoney) {
    validationErrors.push(`Row ${line}: quantity, rate and line total must all be numbers`);
  }
  for (const total of parsedPreview.unreadableTotals) {
    validationErrors.push(`Container total ${total} is missing or not a number`);
  }
  // A charge stated as something unreadable is still summed into the
  // chargesTotal and grandTotal the payload carries, so accepting it would
  // write a container whose totals do not match its own charge records.
  for (const charge of parsedPreview.unreadableCharges) {
    validationErrors.push(`Container charge ${charge} is not a number`);
  }
  validationErrors.push(
    ...(await collectPreviewItemErrors(containerPreview.items, getSessionCompanyId(req), allStockItems))
  );
  // This guard is repeated on the import action itself. Never assume the
  // client called Validate, or trust previously-resolved stockItemId.
  const factoryTripCheck = await validateFactoryDispatchPoImport(
    currentCompanyId,
    containerPreview,
    supplier,
    allStockItems
  );
  validationErrors.push(...factoryTripCheck.errors);
  if (factoryTripCheck.identity) {
    const previous = await inspectFactoryTripPoReceipt(currentCompanyId, factoryTripCheck.identity);
    if (previous) {
      validationErrors.push(
        previous.status === "IMPORTED"
          ? "This Factory dispatch truck is already imported into ERP."
          : "An earlier Factory dispatch PO import needs reconciliation; automatic retry is blocked."
      );
    }
  }

  // The explicitly selected invoice currency is stamped on every line (and
  // checked against the sheet) before any Kwacha conversion or write.
  validationErrors.push(...applyExplicitImportCurrency(containerPreview.items, req.body.currency, currentCompanyLink));

  // Reject import if validation fails
  if (validationErrors.length > 0) {
    return {
      done: true as const,
      value: res.status(400).json({
        message: "Validation failed",
        errors: validationErrors,
      }),
    };
  }

  return { done: false as const, supplier, containerPreview, factoryTripCheck };
}
