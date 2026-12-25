import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatAmount, useNotificationsCenterState } from "./useNotificationsCenterState";
import { NotificationsCenterPopoverSection } from "./NotificationsCenterPopoverSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

// ── Main Component ─────────────────────────────────────────────────────────────

export function NotificationsCenter() {
  const { t, tNode } = useModuleTranslation(shellCatalog);
  const {
    activeTab,
    history,
    setHistory,
    notifError,
    retryNotifications,
    hasNextPage,
    hasPreviousPage,
    nextPage,
    previousPage,
    approveMutation,
    approveReq,
    confirmBulkDismiss,
    destAccounts,
    dismissAllICMutation,
    dismissMutation,
    dismissNote,
    dismissReq,
    handleNotifClick,
    icCountData,
    icLoading,
    icRequests,
    markAllReadMutation,
    markReadMutation,
    navigate,
    notifList,
    notifLoading,
    open,
    selectedAccountId,
    selectedCompany,
    setActiveTab,
    setApproveReq,
    setConfirmBulkDismiss,
    setDismissNote,
    setDismissReq,
    setOpen,
    setSelectedAccountId,
    showNotifEmpty,
    totalBadge,
    unreadData,
    unreadInView,
  } = useNotificationsCenterState();

  return (
    <>
      <NotificationsCenterPopoverSection
        activeTab={activeTab}
        history={history}
        setHistory={setHistory}
        notifError={notifError}
        retryNotifications={retryNotifications}
        hasNextPage={hasNextPage}
        hasPreviousPage={hasPreviousPage}
        nextPage={nextPage}
        previousPage={previousPage}
        dismissAllICMutation={dismissAllICMutation}
        handleNotifClick={handleNotifClick}
        icCountData={icCountData}
        icLoading={icLoading}
        icRequests={icRequests}
        markAllReadMutation={markAllReadMutation}
        markReadMutation={markReadMutation}
        navigate={navigate}
        notifList={notifList}
        notifLoading={notifLoading}
        open={open}
        selectedCompany={selectedCompany}
        setActiveTab={setActiveTab}
        setApproveReq={setApproveReq}
        setConfirmBulkDismiss={setConfirmBulkDismiss}
        setDismissNote={setDismissNote}
        setDismissReq={setDismissReq}
        setOpen={setOpen}
        setSelectedAccountId={setSelectedAccountId}
        showNotifEmpty={showNotifEmpty}
        totalBadge={totalBadge}
        unreadData={unreadData}
        unreadInView={unreadInView}
      />

      {/* IC Approve Dialog */}
      <Dialog
        open={!!approveReq}
        onOpenChange={(o) => {
          if (!o) setApproveReq(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shell.approvePayment")}</DialogTitle>
          </DialogHeader>
          {approveReq && (
            <div className="space-y-4 py-2">
              <div className="text-sm space-y-1">
                <p>
                  <span className="text-muted-foreground">{t("shell.from")}</span> {approveReq.fromCompanyName}
                </p>
                <p>
                  <span className="text-muted-foreground">{t("shell.amount")}</span> {formatAmount(approveReq.amount)}
                </p>
                <p>
                  <span className="text-muted-foreground">{t("shell.crSide")}</span> {approveReq.linkDestLedgerName}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dest-account-select">{t("shell.debitAccountWhere")}</Label>
                <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                  <SelectTrigger id="dest-account-select" data-testid="select-dest-account">
                    <SelectValue placeholder={t("shell.selectAccount")} />
                  </SelectTrigger>
                  <SelectContent>
                    {destAccounts
                      .filter((a) => a.id !== approveReq.linkDestLedgerAccountId)
                      .map((a) => (
                        <SelectItem key={a.id} value={String(a.id)}>
                          {a.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <ReceiptVoucherNote approveReq={approveReq} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveReq(null)}>
              {t("shell.cancel")}
            </Button>
            <Button
              onClick={() =>
                approveReq &&
                approveMutation.mutate({ id: approveReq.id, destLedgerAccountId: parseInt(selectedAccountId) })
              }
              disabled={!selectedAccountId || approveMutation.isPending}
              data-testid="button-confirm-approve"
            >
              {approveMutation.isPending ? t("shell.approving") : t("shell.approvePost")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm that bulk dismissal is a request decision, not just hiding an alert. */}
      <Dialog
        open={confirmBulkDismiss}
        onOpenChange={(value) => {
          if (!dismissAllICMutation.isPending) setConfirmBulkDismiss(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shell.dismissAllIntercompany")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {tNode("shell.dismissAllPending", { count: icRequests.length })}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={dismissAllICMutation.isPending}
              onClick={() => setConfirmBulkDismiss(false)}
            >
              {t("shell.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={icRequests.length === 0 || dismissAllICMutation.isPending}
              data-testid="button-confirm-ic-dismiss-all"
              onClick={() => dismissAllICMutation.mutate(icRequests.map((request) => request.id))}
            >
              {dismissAllICMutation.isPending
                ? t("shell.dismissing")
                : t("shell.dismissAll", { count: String(icRequests.length) })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* IC Dismiss Dialog */}
      <Dialog
        open={!!dismissReq}
        onOpenChange={(o) => {
          if (!o) setDismissReq(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("shell.dismissRequest")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">{t("shell.markRequestDismissed")}</p>
            <div className="space-y-2">
              <Label htmlFor="dismiss-note">{t("shell.noteOptional")}</Label>
              <Textarea
                id="dismiss-note"
                placeholder={t("shell.reasonDismissal")}
                value={dismissNote}
                onChange={(e) => setDismissNote(e.target.value)}
                data-testid="input-dismiss-note"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDismissReq(null)}>
              {t("shell.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => dismissReq && dismissMutation.mutate({ id: dismissReq.id, note: dismissNote })}
              disabled={dismissMutation.isPending}
              data-testid="button-confirm-dismiss"
            >
              {dismissMutation.isPending ? t("shell.dismissing") : t("shell.dismiss")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReceiptVoucherNote({
  approveReq,
}: {
  approveReq: NonNullable<ReturnType<typeof useNotificationsCenterState>["approveReq"]>;
}) {
  const { tNode } = useModuleTranslation(shellCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("shell.receiptVoucher", {
        destCompanyName: <strong>{approveReq.destCompanyName}</strong>,
        linkDestLedgerName: approveReq.linkDestLedgerName,
      })}
    </p>
  );
}
