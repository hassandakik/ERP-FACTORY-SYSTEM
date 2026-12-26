import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatUsd } from "@/lib/moneyDisplay";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { CheckCircle, ArrowRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { IntercompanyRequestActions } from "./IntercompanyRequestActions";
import { IntercompanyRequestDismissDialog } from "./IntercompanyRequestDismissDialog";
import { useIntercompanyRequestsData } from "./useIntercompanyRequestsData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog, intercompanyText } from "@/i18n/catalog/intercompany";

import { type Dispatch, type SetStateAction } from "react";

function formatRequestAmount(amount: string) {
  const hasFraction = /\.\d*[1-9]/.test(amount);
  return formatUsd(amount, hasFraction ? 2 : 0, 2);
}

function receivedIntoText(ledgerName: string, accounts: Array<{ id: number; name: string }>, accountId: string) {
  const account = accountId ? accounts.find((candidate) => candidate.id === parseInt(accountId)) : undefined;
  return intercompanyText("intercompany.receivedFromInto", {
    linkDestLedgerName: ledgerName,
    drName: account?.name ?? intercompanyText("intercompany.theSelectedAccount"),
  });
}

export default function IntercompanyRequests() {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const intercompanyRequestsData = useIntercompanyRequestsData();
  const {
    statusFilter,
    setStatusFilter,
    approveDialogRequest,
    setApproveDialogRequest,
    dismissDialogRequest,
    setDismissDialogRequest,
    selectedAccountId,
    setSelectedAccountId,
    approveDescription,
    setApproveDescription,
    setDismissNote,
    requests,
    isLoading,
    isError,
    refetch,
    destAccounts,
    approveMutation,
    dismissMutation,
    handleApprove,
    handleDismiss,
  } = intercompanyRequestsData;

  return (
    <div className="space-y-4 max-w-5xl mx-auto sm:p-6">
      {/* Header */}
      <IntercompanyRequestsHeader statusFilter={statusFilter} setStatusFilter={setStatusFilter} />

      {/* List */}
      {isLoading ? (
        <LoadingState className="py-8" />
      ) : isError && requests.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel={t("intercompany.tryAgain")} className="py-8" />
      ) : requests.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {statusFilter === "pending" ? (
              <div className="flex flex-col items-center gap-2">
                <CheckCircle className="h-8 w-8 text-success-soft-foreground" />
                <p className="font-medium">{t("intercompany.allCaughtUpNo")}</p>
              </div>
            ) : (
              <p>{tNode("intercompany.noRequestsFound", { statusFilter })}</p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => (
            <Card key={req.id} data-testid={`card-ic-request-${req.id}`}>
              <CardContent className="pt-4 pb-4">
                <div className="flex flex-wrap gap-4 items-start justify-between">
                  {/* Company flow */}
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span>{req.fromCompanyName}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0 rtl:-scale-x-100" />
                    <span>{req.destCompanyName}</span>
                  </div>
                  <StatusBadge
                    status={req.status === "approved" || req.status === "dismissed" ? req.status : "pending"}
                  />
                </div>

                <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-muted-foreground text-xs">{uiLabel("date")}</p>
                    <p className="font-medium">{req.fromVoucherDate}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs">{uiLabel("amount")}</p>
                    <p className="font-medium tabular-nums">{formatDisplayUsd(req.amount, 0, 2)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs">{t("intercompany.icAccountCr")}</p>
                    <p className="font-medium">{req.linkDestLedgerName}</p>
                  </div>
                </div>

                {req.description && <p className="mt-2 text-sm text-muted-foreground">{req.description}</p>}

                {req.status === "approved" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {tNode("intercompany.approvedBy", {
                      approvedByUsername: <strong>{req.approvedByUsername}</strong>,
                      approvedAt:
                        req.approvedAt && ` · ${formatDistanceToNow(new Date(req.approvedAt), { addSuffix: true })}`,
                      chosenAccountName:
                        req.chosenAccountName &&
                        ` ${t("intercompany.dr", { chosenAccountName: req.chosenAccountName })}`,
                    })}
                  </p>
                )}
                {req.status === "dismissed" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {tNode("intercompany.dismissedBy", {
                      approvedByUsername: <strong>{req.approvedByUsername}</strong>,
                      dismissNote: req.dismissNote && ` · "${req.dismissNote}"`,
                    })}
                  </p>
                )}

                {req.status === "pending" && (
                  <IntercompanyRequestActions
                    setApproveDialogRequest={setApproveDialogRequest}
                    req={req}
                    setSelectedAccountId={setSelectedAccountId}
                    setApproveDescription={setApproveDescription}
                    setDismissDialogRequest={setDismissDialogRequest}
                    setDismissNote={setDismissNote}
                  />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Approve Dialog */}
      <Dialog
        open={!!approveDialogRequest}
        onOpenChange={(open) => {
          if (!open) {
            setApproveDialogRequest(null);
            setApproveDescription("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("intercompany.approvePaymentRequest")}</DialogTitle>
          </DialogHeader>
          {approveDialogRequest && (
            <div className="space-y-4 py-2">
              <PaymentRequestSummary request={approveDialogRequest} />
              <div className="space-y-2">
                <Label htmlFor="dest-account-select">{t("intercompany.debitAccountWhereMoney")}</Label>
                <UnifiedAccountPicker
                  options={destAccounts
                    .filter((a) => a.id !== approveDialogRequest.linkDestLedgerAccountId)
                    .map((a) => ({ value: String(a.id), name: a.name }))}
                  value={selectedAccountId}
                  onChange={setSelectedAccountId}
                  placeholder={t("intercompany.selectAccount")}
                  testId={"select-dest-account"}
                  id="dest-account-select"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="approve-description">
                  {t("intercompany.description")}{" "}
                  <span className="text-muted-foreground font-normal">{t("intercompany.optional")}</span>
                </Label>
                <Textarea
                  id="approve-description"
                  rows={2}
                  placeholder={receivedIntoText(
                    approveDialogRequest.linkDestLedgerName,
                    destAccounts,
                    selectedAccountId
                  )}
                  value={approveDescription}
                  onChange={(e) => setApproveDescription(e.target.value)}
                  data-testid="input-approve-description"
                  className="resize-none text-sm"
                />
                <p className="text-xs text-muted-foreground">{t("intercompany.leaveBlankToUse")}</p>
              </div>
              <p className="text-xs text-muted-foreground">
                {tNode("intercompany.aReceiptVoucherWill", {
                  destCompanyName: <strong>{approveDialogRequest.destCompanyName}</strong>,
                  linkDestLedgerName: approveDialogRequest.linkDestLedgerName,
                })}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveDialogRequest(null)}>
              {uiLabel("cancel")}
            </Button>
            <Button
              onClick={handleApprove}
              disabled={!selectedAccountId || approveMutation.isPending}
              data-testid="button-confirm-approve"
            >
              {approveMutation.isPending ? t("intercompany.approving") : t("intercompany.approvePost")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dismiss Dialog */}
      <IntercompanyRequestDismissDialog
        dismissDialogRequest={dismissDialogRequest}
        setDismissDialogRequest={setDismissDialogRequest}
        handleDismiss={handleDismiss}
        dismissMutation={dismissMutation}
      />
    </div>
  );
}

function IntercompanyRequestsHeader({
  statusFilter,
  setStatusFilter,
}: {
  statusFilter: string;
  setStatusFilter: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <PageHeader
      title={t("intercompany.intercompanyPaymentRequests")}
      subtitle={t("intercompany.reviewAndApproveCross")}
    >
      <Select value={statusFilter} onValueChange={setStatusFilter} data-testid="select-status-filter">
        <SelectTrigger className="w-full sm:w-36" data-testid="select-trigger-status">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pending">{uiLabel("pending")}</SelectItem>
          <SelectItem value="approved">{uiLabel("approved")}</SelectItem>
          <SelectItem value="dismissed">{t("intercompany.dismissed")}</SelectItem>
        </SelectContent>
      </Select>
    </PageHeader>
  );
}

function PaymentRequestSummary({
  request: approveDialogRequest,
}: {
  request: NonNullable<ReturnType<typeof useIntercompanyRequestsData>["approveDialogRequest"]>;
}) {
  const { t, tNode } = useModuleTranslation(intercompanyCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <div className="text-sm space-y-1">
      <p>
        <span className="text-muted-foreground">{t("intercompany.from")}</span> {approveDialogRequest.fromCompanyName}
      </p>
      <p>
        <span className="text-muted-foreground">{t("intercompany.amount")}</span>{" "}
        <span className="tabular-nums">
          {formatDisplayUsd(approveDialogRequest.amount, 0, 2)}{" "}
          <span className="text-xs text-muted-foreground">
            {tNode("intercompany.booked", { amount: formatRequestAmount(approveDialogRequest.amount) })}
          </span>
        </span>
      </p>
      <p>
        <span className="text-muted-foreground">{t("intercompany.crSide")}</span>{" "}
        {approveDialogRequest.linkDestLedgerName}
      </p>
    </div>
  );
}
