// Extracted from ./FactoryPendingInvoiceVerify.tsx
import { Button } from "@/components/ui/button";
import { FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Check, CheckCircle, Wrench } from "lucide-react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { OrderDetail } from "@/pages/factory/factorypendinginvoiceverify/types";
import type { ClientErrorLike } from "@/lib/clientError";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryPendingInvoiceVerifyActions({
  isPending,
  isVerified,
  canChange,
  setShowApproveDialog,
  verifyMutation,
  isDeveloper,
  orderDetail,
  setShowFixBalesDialog,
  forceSyncMutation,
  fetchFinalizePreview,
  finalizeMutation,
  previewLoading,
}: {
  isPending: boolean;
  isVerified: boolean;
  canChange: boolean;
  setShowApproveDialog: Dispatch<SetStateAction<boolean>>;
  verifyMutation: UseMutationResult<void, ClientErrorLike, { approved: boolean; notes?: string }, unknown>;
  isDeveloper: boolean;
  orderDetail: OrderDetail | undefined;
  setShowFixBalesDialog: Dispatch<SetStateAction<boolean>>;
  forceSyncMutation: UseMutationResult<void, ClientErrorLike, void, unknown>;
  fetchFinalizePreview: () => Promise<void>;
  finalizeMutation: UseMutationResult<void, ClientErrorLike, string | undefined, unknown>;
  previewLoading: boolean;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
      <div className="flex items-center gap-2"></div>

      {/* Phones pin the verification actions above the home indicator; sm+ keeps the inline row. */}
      <FactoryMobileActionBar
        className={`sm:items-center sm:gap-2 ${(isPending || isVerified) && canChange ? "" : "hidden sm:flex"}`}
        data-testid="verify-mobile-actions"
      >
        {isPending && canChange && (
          <Button
            onClick={() => setShowApproveDialog(true)}
            disabled={verifyMutation.isPending}
            data-testid="button-approve-verify"
          >
            <Check className="me-2 h-4 w-4" />
            {t("factory-sales.approveVerify")}
          </Button>
        )}
        {isVerified && isDeveloper && canChange && orderDetail?.invoiceNumber && (
          <Button
            variant="outline"
            onClick={() => setShowFixBalesDialog(true)}
            disabled={forceSyncMutation.isPending}
            data-testid="button-fix-bale-status"
          >
            <Wrench className="me-2 h-4 w-4" />
            {t("factory-sales.fixBaleStatuses")}
          </Button>
        )}
        {isVerified && canChange && (
          <Button
            onClick={voidAsync(fetchFinalizePreview)}
            disabled={finalizeMutation.isPending || previewLoading}
            data-testid="button-finalize-invoice"
          >
            <CheckCircle className="me-2 h-4 w-4" />
            {t("factory-sales.finalizeInvoice2")}
          </Button>
        )}
      </FactoryMobileActionBar>
    </div>
  );
}
