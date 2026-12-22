// Extracted from ./VoucherDetailsDialog.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useAppMode } from "@/contexts/AppModeContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import type { VoucherDetailsDialogProps } from "./voucherdetailsdialog/types";
import { PurchaseVoucherEntries } from "./voucherdetailsdialog/PurchaseVoucherEntries";

export function renderPurchaseEntries(
  props: VoucherDetailsDialogProps,
  isPOSUser: boolean,
  appMode: ReturnType<typeof useAppMode>,
  company: NonNullable<ReturnType<typeof useOptionalCompany>>["selectedCompany"] | undefined
) {
  return (
    <PurchaseVoucherEntries
      viewVoucherEntries={props.viewVoucherEntries}
      purchaseOrderData={props.purchaseOrderData}
      readOnlyPreview={!!props.crossCompanyPreview}
      poSupplierBalance={props.poSupplierBalance}
      showAccountingEntries={
        (appMode === "properties" || company?.companyType === "properties") &&
        !hasRolePermission(props.user?.currentRole, "pos.terminal")
      }
      entryBalances={props.entryBalances}
      isPOSUser={isPOSUser}
      formatAmount={props.formatAmount}
      onOpenChange={props.onOpenChange}
      navigate={props.navigate}
    />
  );
}
