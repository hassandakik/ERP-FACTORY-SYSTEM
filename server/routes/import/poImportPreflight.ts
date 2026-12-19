import { storage } from "../../storage";
import type { Container } from "@shared/schema";
import type { Request, Response } from "express";
import { purchasingEnrollment } from "../../services/intercompany/propertiesPurchasingPolicy";

export function missingImportFields({ fileHash, containerNumber, supplierId, importDate, preview }: Request["body"]) {
  return !fileHash || !containerNumber || !supplierId || !importDate || !preview;
}
export async function resolveImportCompany(currentCompanyId: number) {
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
  return {
    currentCompanyLink,
    enrollment,
    parentCompanyId,
    isSubsidiary,
    companyType,
    isSpCompany,
    configuredIntercompanyCreditAccountId,
  };
}
export async function rejectOccupiedContainer(
  existingContainerCheck: Container,
  companyId: number,
  containerNumber: string,
  res: Response
) {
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
}
