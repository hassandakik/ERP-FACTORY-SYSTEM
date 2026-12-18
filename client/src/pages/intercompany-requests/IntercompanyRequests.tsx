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

function formatRequestAmount(amount: string) {
  const hasFraction = /\.\d*[1-9]/.test(amount);
  return formatUsd(amount, hasFraction ? 2 : 0, 2);
}

export default function IntercompanyRequests() {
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
      <PageHeader
        title="Intercompany Payment Requests"
        subtitle="Review and approve cross-company payment notifications"
      >
        <Select value={statusFilter} onValueChange={setStatusFilter} data-testid="select-status-filter">
          <SelectTrigger className="w-full sm:w-36" data-testid="select-trigger-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">{uiLabel("pending")}</SelectItem>
            <SelectItem value="approved">{uiLabel("approved")}</SelectItem>
            <SelectItem value="dismissed">Dismissed</SelectItem>
          </SelectContent>
        </Select>
      </PageHeader>

      {/* List */}
      {isLoading ? (
        <LoadingState className="py-8" />
      ) : isError && requests.length === 0 ? (
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-8" />
      ) : requests.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {statusFilter === "pending" ? (
              <div className="flex flex-col items-center gap-2">
                <CheckCircle className="h-8 w-8 text-success-soft-foreground" />
                <p className="font-medium">All caught up — no pending requests</p>
              </div>
            ) : (
              <p>No {statusFilter} requests found.</p>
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
                    <p className="text-muted-foreground text-xs">IC Account (CR)</p>
                    <p className="font-medium">{req.linkDestLedgerName}</p>
                  </div>
                </div>

                {req.description && <p className="mt-2 text-sm text-muted-foreground">{req.description}</p>}

                {req.status === "approved" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Approved by <strong>{req.approvedByUsername}</strong>
                    {req.approvedAt && ` · ${formatDistanceToNow(new Date(req.approvedAt), { addSuffix: true })}`}
                    {req.chosenAccountName && ` · DR: ${req.chosenAccountName}`}
                  </p>
                )}
                {req.status === "dismissed" && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Dismissed by <strong>{req.approvedByUsername}</strong>
                    {req.dismissNote && ` · "${req.dismissNote}"`}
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
            <DialogTitle>Approve Payment Request</DialogTitle>
          </DialogHeader>
          {approveDialogRequest && (
            <div className="space-y-4 py-2">
              <PaymentRequestSummary request={approveDialogRequest} />
              <div className="space-y-2">
                <Label htmlFor="dest-account-select">Debit account (where money was received)</Label>
                <UnifiedAccountPicker
                  options={destAccounts
                    .filter((a) => a.id !== approveDialogRequest.linkDestLedgerAccountId)
                    .map((a) => ({ value: String(a.id), name: a.name }))}
                  value={selectedAccountId}
                  onChange={setSelectedAccountId}
                  placeholder={"Select account…"}
                  testId={"select-dest-account"}
                  id="dest-account-select"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="approve-description">
                  Description <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Textarea
                  id="approve-description"
                  rows={2}
                  placeholder={(() => {
                    const drName = selectedAccountId
                      ? (destAccounts.find((a) => a.id === parseInt(selectedAccountId))?.name ?? "selected account")
                      : "selected account";
                    return `Received from ${approveDialogRequest.linkDestLedgerName} into ${drName}`;
                  })()}
                  value={approveDescription}
                  onChange={(e) => setApproveDescription(e.target.value)}
                  data-testid="input-approve-description"
                  className="resize-none text-sm"
                />
                <p className="text-xs text-muted-foreground">Leave blank to use the placeholder text automatically.</p>
              </div>
              <p className="text-xs text-muted-foreground">
                A Receipt voucher will be created in <strong>{approveDialogRequest.destCompanyName}</strong>: DR
                selected account · CR {approveDialogRequest.linkDestLedgerName}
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
              {approveMutation.isPending ? "Approving…" : "Approve & Post"}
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

function PaymentRequestSummary({
  request: approveDialogRequest,
}: {
  request: NonNullable<ReturnType<typeof useIntercompanyRequestsData>["approveDialogRequest"]>;
}) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  return (
    <div className="text-sm space-y-1">
      <p>
        <span className="text-muted-foreground">From:</span> {approveDialogRequest.fromCompanyName}
      </p>
      <p>
        <span className="text-muted-foreground">Amount:</span>{" "}
        <span className="tabular-nums">
          {formatDisplayUsd(approveDialogRequest.amount, 0, 2)}{" "}
          <span className="text-xs text-muted-foreground">
            (booked {formatRequestAmount(approveDialogRequest.amount)})
          </span>
        </span>
      </p>
      <p>
        <span className="text-muted-foreground">CR side:</span> {approveDialogRequest.linkDestLedgerName}
      </p>
    </div>
  );
}
