// Extracted from ./VoucherDetailsDialog.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { showVoucherNoteItems } from "@shared/voucherNoteItems";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { voucherNoteLabels } from "@/i18n/voucherKpiTranslations";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { createEntryNameResolver } from "./voucherdetailsdialog/utils";
import { retailSaleIdFromVoucher } from "./voucherdetailsdialog/RetailSaleVoucherDetails";
import { retailPurchaseIdFromVoucher } from "./RetailSupplierReceiptDetails";
import { projectGcOwnerWithdrawalForDisplay } from "./voucherGcOwnerWithdrawalDisplay";

export function voucherDialogPresentation(
  props: VoucherDetailsDialogProps,
  selectedVoucher: NonNullable<VoucherDetailsDialogProps["selectedVoucher"]>,
  company: NonNullable<ReturnType<typeof useOptionalCompany>>["selectedCompany"] | undefined,
  language: ReturnType<typeof useApplicationLanguageCode>
) {
  const { employees = [], ledgerAccounts = [], bankAccounts = [] } = props;
  const { retailSaleId, isRetailSale, retailPurchaseId } = retailVoucherLinks(props, selectedVoucher, company);
  const { localNote, ownerNoteItems, showNoteItems, description } = notePresentation(
    props,
    selectedVoucher,
    company,
    language
  );
  const { isPOSUser, isAutomaticFx, mayCorrectFx } = fxAccess(props, selectedVoucher);
  const resolveEntryName = createEntryNameResolver(employees, ledgerAccounts, bankAccounts);
  const isInvoiceLike =
    selectedVoucher.voucherType === "Purchase" ||
    selectedVoucher.voucherType === "Sales" ||
    selectedVoucher.voucherType === "POS";
  const isSalesLike = selectedVoucher.voucherType === "Sales" || selectedVoucher.voucherType === "POS";
  const gcOwnerWithdrawalPresentation =
    selectedVoucher.voucherType === "Journal"
      ? projectGcOwnerWithdrawalForDisplay(props.viewVoucherEntries, props.entryBalances)
      : { entries: props.viewVoucherEntries, entryBalances: props.entryBalances };
  return {
    retailSaleId,
    isRetailSale,
    retailPurchaseId,
    localNote,
    ownerNoteItems,
    showNoteItems,
    description,
    isPOSUser,
    isAutomaticFx,
    mayCorrectFx,
    resolveEntryName,
    isInvoiceLike,
    isSalesLike,
    gcOwnerWithdrawalPresentation,
  };
}

function retailVoucherLinks(
  props: Parameters<typeof voucherDialogPresentation>[0],
  selectedVoucher: Parameters<typeof voucherDialogPresentation>[1],
  company: Parameters<typeof voucherDialogPresentation>[2]
) {
  const retailSaleId =
    !props.crossCompanyPreview && company?.companyType === "retail" ? retailSaleIdFromVoucher(selectedVoucher) : null;
  const isRetailSale = retailSaleId !== null && !!company;
  const retailPurchaseId =
    !props.crossCompanyPreview &&
    company?.companyType === "retail" &&
    !hasRolePermission(props.user?.role, "pos.terminal")
      ? retailPurchaseIdFromVoucher(selectedVoucher)
      : null;
  return { retailSaleId, isRetailSale, retailPurchaseId };
}

function notePresentation(
  props: Parameters<typeof voucherDialogPresentation>[0],
  selectedVoucher: Parameters<typeof voucherDialogPresentation>[1],
  company: Parameters<typeof voucherDialogPresentation>[2],
  language: Parameters<typeof voucherDialogPresentation>[3]
) {
  const localNote = !props.crossCompanyPreview && showVoucherNoteItems(company?.code, selectedVoucher.voucherType);
  const ownerNoteItems = props.crossCompanyPreview?.noteItems;
  const showNoteItems = localNote || ownerNoteItems !== undefined;
  // The writer historically used "for customer return" as a default in both directions.
  const description =
    showNoteItems &&
    selectedVoucher.voucherType === "Debit Note" &&
    selectedVoucher.description === "Debit Note for customer return"
      ? voucherNoteLabels.stockIssued[language]
      : selectedVoucher.description;
  return { localNote, ownerNoteItems, showNoteItems, description };
}

function fxAccess(
  props: Parameters<typeof voucherDialogPresentation>[0],
  selectedVoucher: Parameters<typeof voucherDialogPresentation>[1]
) {
  const isPOSUser = !props.user || hasRolePermission(props.user?.role, "pos.terminal");
  const isJournalTransfer = () =>
    selectedVoucher.voucherType === "Journal" &&
    ((selectedVoucher.description ?? "").startsWith("Automatic FX revaluation (") ||
      (selectedVoucher.description ?? "").startsWith("Corrected automatic FX revaluation for "));
  const isAutomaticFx = isJournalTransfer();
  const mayCorrectFx =
    !props.crossCompanyPreview &&
    isAutomaticFx &&
    (hasRolePermission(props.user?.role, "company.admin") || hasRolePermission(props.user?.role, "company.owner"));
  return { isPOSUser, isAutomaticFx, mayCorrectFx };
}
