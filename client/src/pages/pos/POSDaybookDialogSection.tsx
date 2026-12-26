import type { PosDaybookEditDecision } from "../../../../shared/posDaybookEditPolicy";
import type { ExistingRecordChangeAccess } from "../../hooks/useExistingRecordChangeAccess";
import type { Voucher, VoucherWithItems } from "./posdaybook/types";
import type { AuthMe } from "../../../../shared/apiTypes";
// Extracted from ./POSDaybook.tsx to keep that module under the source-size cap.
import { Lock, MessageCircle, Pencil, Undo2, X } from "lucide-react";
import { useLocation } from "wouter";
import { type UseMutationResult, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { posDaybookEditEligibility, posDaybookEditMessages } from "@shared/posDaybookEditPolicy";
import { posDaybookTransferText } from "@shared/posDaybookTransferText";
import { POSDaybookTransferDetails } from "./POSDaybookTransferDetails";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { usePOSDaybookState } from "./usePOSDaybookState";
import { usePrintPosReceipt } from "./utils/usePrintPosReceipt";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatPostedSaleDisplay } from "@/lib/postedSalesDisplay";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
import { type PosDaybookDetails, PosDaybookReceiptLines } from "./PosDaybookReceiptLines";

/** A POS user may resend only their own sales. */
function isOwnVoucher(voucher: { userId?: unknown } | null | undefined, user: { id?: unknown } | null | undefined) {
  return voucher?.userId != null && String(voucher.userId) === String(user?.id);
}

export function POSDaybookDialogSection({
  canEditDaybook,
  currentUser,
  canSeeProfitCost,
  detailsLoading,
  isAdminOrOwner,
  optionalMutation,
  recordChanges,
  selectedVoucher,
  setOptionalVoucher,
  setSelectedVoucher,
  voucherDetails,
  whatsappMutation,
}: Pick<
  ReturnType<typeof usePOSDaybookState>,
  | "canEditDaybook"
  | "currentUser"
  | "canSeeProfitCost"
  | "detailsLoading"
  | "formatCashAmount"
  | "isAdminOrOwner"
  | "optionalMutation"
  | "recordChanges"
  | "selectedVoucher"
  | "setOptionalVoucher"
  | "setSelectedVoucher"
  | "voucherDetails"
  | "whatsappMutation"
>) {
  const { t } = useModuleTranslation(posCatalog);
  const printReceipt = usePrintPosReceipt();
  const [, navigate] = useLocation();
  const isTransfer = Boolean(selectedVoucher && selectedVoucher.voucherType !== "Sales");
  const { selectedCompany } = useCompany();
  const { data: liveAccess } = useQuery<{
    role: string;
    daybookEditDays: number;
    posViewOnly: boolean;
    businessDate: string;
  }>({
    queryKey: ["/api/pos/daybook-edit-status", selectedCompany?.id, selectedVoucher?.id],
    enabled: Boolean(selectedCompany?.id && selectedVoucher),
    queryFn: async () => {
      const response = await fetch("/api/pos/daybook-edit-status", { credentials: "include" });
      if (!response.ok) throw new Error(posDaybookEditMessages.accessCheckFailed);
      return response.json();
    },
    refetchInterval: 30_000,
    retry: false,
  });
  const { posUser, permission } = resolveDaybookPermissions(liveAccess, currentUser, selectedVoucher);
  const canEditSelected = Boolean(
    isPostedSale(selectedVoucher, recordChanges) &&
    (posUser ? Boolean(liveAccess && permission.allowed) : canEditDaybook)
  );
  const renderTooltipProvider = () => (
    <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
      <Button variant="outline" onClick={() => setSelectedVoucher(null)}>
        <X className="me-2 h-4 w-4" />
        {t("pos.pOSDaybookDialogSection.close")}
      </Button>
      {!isTransfer && (
        <ExportButton
          kind="print"
          variant="outline"
          disabled={!voucherDetails}
          onClick={() => voucherDetails && printReceipt(voucherDetails.id)}
        />
      )}
      {canEditEntry(isTransfer, recordChanges, posUser, selectedVoucher, currentUser) && (
        <ResendWhatsappButton voucherDetails={voucherDetails} whatsappMutation={whatsappMutation} />
      )}
      {canManageSale(recordChanges, isAdminOrOwner, selectedVoucher) && (
        <Button
          variant="outline"
          disabled={optionalMutation.isPending}
          onClick={() => setOptionalVoucher(selectedVoucher)}
          data-testid="pos-daybook-make-optional"
        >
          <Undo2 className="me-2 h-4 w-4" />
          {t("pos.pOSDaybookDialogSection.makeOptional")}
        </Button>
      )}
      {!isTransfer && recordChanges.allowed && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button
                  disabled={!canEditSelected || !voucherDetails}
                  onClick={() => {
                    if (!canEditSelected || !selectedVoucher) return;
                    const id = selectedVoucher.id;
                    setSelectedVoucher(null);
                    navigate(`/pos/edit/${id}`);
                  }}
                  data-testid="pos-daybook-edit-sale"
                >
                  {canEditSelected ? <Pencil className="me-2 h-4 w-4" /> : <Lock className="me-2 h-4 w-4" />}
                  {t("pos.pOSDaybookDialogSection.editTransaction")}
                </Button>
              </span>
            </TooltipTrigger>
            {!canEditSelected && <TooltipContent>{permissionMessage(posUser, permission)}</TooltipContent>}
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
  return (
    <Dialog
      open={Boolean(selectedVoucher)}
      onOpenChange={(open) => {
        if (!open) {
          setSelectedVoucher(null);
        }
      }}
    >
      <DialogContent className="flex max-h-[85vh] w-[95vw] max-w-4xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>
            {isTransfer ? posDaybookTransferText.heading : t("pos.posSaleDetails")} - {selectedVoucher?.voucherNumber}
          </DialogTitle>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto">
          {detailsLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} className="h-14 w-full" />
              ))}
            </div>
          ) : voucherDetails && isTransfer ? (
            <POSDaybookTransferDetails transfer={voucherDetails.transferData} />
          ) : voucherDetails ? (
            <PosDaybookSaleDetails voucherDetails={voucherDetails} canSeeProfitCost={canSeeProfitCost} />
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              {t("pos.pOSDaybookDialogSection.saleDetailsCouldNotBeLoaded")}
            </div>
          )}
        </div>
        {renderTooltipProvider()}
      </DialogContent>
    </Dialog>
  );
}
function ResendWhatsappButton({
  voucherDetails,
  whatsappMutation,
}: {
  voucherDetails: VoucherWithItems | undefined;
  whatsappMutation: UseMutationResult<Voucher, Error, Voucher, unknown>;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <Button
      variant="outline"
      disabled={!voucherDetails || whatsappMutation.isPending}
      onClick={() => voucherDetails && whatsappMutation.mutate(voucherDetails)}
    >
      <MessageCircle className="me-2 h-4 w-4" />
      {t("pos.pOSDaybookDialogSection.resendWhatsapp")}
    </Button>
  );
}

function PosDaybookSaleDetails({
  voucherDetails,
  canSeeProfitCost,
}: {
  voucherDetails: PosDaybookDetails;
  canSeeProfitCost: boolean;
}) {
  const { tNode } = useModuleTranslation(posCatalog);
  const currency = useCurrencyContext();
  return (
    <div className="space-y-4">
      <PosDaybookReceiptHeader voucherDetails={voucherDetails} />
      <PosDaybookReceiptLines voucherDetails={voucherDetails} canSeeProfitCost={canSeeProfitCost} />
      <div className="flex justify-end text-lg font-semibold">
        {tNode("pos.pOSDaybookDialogSection.total2", {
          voucherDetails: formatPostedSaleDisplay(voucherDetails, currency),
        })}
      </div>
    </div>
  );
}

function PosDaybookReceiptHeader({ voucherDetails }: { voucherDetails: PosDaybookDetails }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2">
      <div>
        <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.receipt")}</span>{" "}
        {voucherDetails.voucherNumber}
      </div>
      <div>
        <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.date")}</span>{" "}
        {voucherDetails.voucherDate}
      </div>
      <div>
        <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.location")}</span>{" "}
        {voucherDetails.locationName || t("pos.location", { locationId: voucherDetails.locationId })}
      </div>
      <div>
        <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.type")}</span>{" "}
        {voucherDetails.voucherType}
      </div>
      {voucherDetails.customerName && (
        <div>
          <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.customer")}</span>{" "}
          {voucherDetails.customerName}
        </div>
      )}
      {voucherDetails.isCreditSale && (
        <div className="font-semibold">{t("pos.pOSDaybookDialogSection.creditSale")}</div>
      )}
      {voucherDetails.description && (
        <div className="sm:col-span-2">
          <span className="text-muted-foreground">{t("pos.pOSDaybookDialogSection.notes")}</span>{" "}
          {voucherDetails.description}
        </div>
      )}
    </div>
  );
}

function permissionMessage(posUser: boolean, permission: PosDaybookEditDecision) {
  return posUser && permission.reason === "outside-window"
    ? posText("pos.thisSaleIsOutside")
    : posText("pos.youDoNotHave");
}

function canManageSale(
  recordChanges: ExistingRecordChangeAccess,
  isAdminOrOwner: boolean,
  selectedVoucher: Voucher | null
) {
  return (
    recordChanges.allowed && isAdminOrOwner && selectedVoucher?.voucherType === "Sales" && !selectedVoucher.optional
  );
}

function canEditEntry(
  isTransfer: boolean,
  recordChanges: ExistingRecordChangeAccess,
  posUser: boolean,
  selectedVoucher: Voucher | null,
  currentUser: AuthMe | undefined
) {
  return !isTransfer && recordChanges.allowed && (!posUser || isOwnVoucher(selectedVoucher, currentUser));
}

function isPostedSale(selectedVoucher: Voucher | null, recordChanges: ExistingRecordChangeAccess) {
  return selectedVoucher?.voucherType === "Sales" && !selectedVoucher.optional && recordChanges.allowed;
}

function resolveDaybookPermissions(
  liveAccess: { role: string; daybookEditDays: number; posViewOnly: boolean; businessDate: string } | undefined,
  currentUser: AuthMe | undefined,
  selectedVoucher: Voucher | null
) {
  const posUser = (liveAccess?.role ?? currentUser?.role) === "POS";
  const permission = posDaybookEditEligibility({
    originalDate: selectedVoucher?.voucherDate || "",
    businessDate: liveAccess?.businessDate ?? "",
    editDays: Number(liveAccess?.daybookEditDays ?? 0),
    viewOnly: Boolean(liveAccess?.posViewOnly ?? currentUser?.posViewOnly),
  });
  return { posUser, permission };
}
