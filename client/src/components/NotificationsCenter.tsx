import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatAmount, useNotificationsCenterState } from "./useNotificationsCenterState";
import { NotificationsCenterPopoverSection } from "./NotificationsCenterPopoverSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { FormDialog } from "@/components/form-dialog/FormDialog";

// ── Main Component ─────────────────────────────────────────────────────────────

export function NotificationsCenter() {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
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
    approveForm,
    approveMutation,
    approveReq,
    confirmBulkDismiss,
    destAccounts,
    dismissAllICMutation,
    dismissForm,
    dismissMutation,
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
  const selectedAccountId = approveForm.watch("selectedAccountId");
  const dismissNote = dismissForm.watch("dismissNote");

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
      <FormDialog
        open={!!approveReq}
        onOpenChange={(o) => {
          if (!o) setApproveReq(null);
        }}
        title={t("panels.approvePayment")}
        form={approveForm}
        resetValues={() => approveForm.getValues()}
        onSubmit={async () => {
          if (approveReq)
            await approveMutation.mutateAsync({ id: approveReq.id, destLedgerAccountId: parseInt(selectedAccountId) });
        }}
        otherErrors="caller"
        pending={approveMutation.isPending}
        submit={{
          disabled: !selectedAccountId,
          label: t("panels.approvePost"),
          pendingLabel: t("panels.approving"),
          testId: "button-confirm-approve",
        }}
        cancel={{ label: t("panels.cancel") }}
      >
        {approveReq && (
          <div className="space-y-4 py-2">
            <div className="text-sm space-y-1">
              <p>
                <span className="text-muted-foreground">{t("panels.from")}</span> {approveReq.fromCompanyName}
              </p>
              <p>
                <span className="text-muted-foreground">{t("panels.amount")}</span> {formatAmount(approveReq.amount)}
              </p>
              <p>
                <span className="text-muted-foreground">{t("panels.crSide")}</span> {approveReq.linkDestLedgerName}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dest-account-select">{t("panels.debitAccountWhere")}</Label>
              <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                <SelectTrigger id="dest-account-select" data-testid="select-dest-account">
                  <SelectValue placeholder={t("panels.selectAccount")} />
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
      </FormDialog>

      {/* Confirm that bulk dismissal is a request decision, not just hiding an alert. */}
      <Dialog
        open={confirmBulkDismiss}
        onOpenChange={(value) => {
          if (!dismissAllICMutation.isPending) setConfirmBulkDismiss(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("panels.dismissAllIntercompany")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {tNode("panels.dismissAllPending", { count: icRequests.length })}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={dismissAllICMutation.isPending}
              onClick={() => setConfirmBulkDismiss(false)}
            >
              {t("panels.cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={icRequests.length === 0}
              isLoading={dismissAllICMutation.isPending && t("panels.dismissing")}
              data-testid="button-confirm-ic-dismiss-all"
              onClick={() => dismissAllICMutation.mutate(icRequests.map((request) => request.id))}
            >
              {t("panels.dismissAll", { count: String(icRequests.length) })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* IC Dismiss Dialog */}
      <FormDialog
        open={!!dismissReq}
        onOpenChange={(o) => {
          if (!o) setDismissReq(null);
        }}
        title={t("panels.dismissRequest")}
        bodyClassName="gap-3"
        form={dismissForm}
        resetValues={() => dismissForm.getValues()}
        onSubmit={async () => {
          if (dismissReq) await dismissMutation.mutateAsync({ id: dismissReq.id, note: dismissNote });
        }}
        otherErrors="caller"
        pending={dismissMutation.isPending}
        submit={{
          variant: "destructive",
          label: t("panels.dismiss"),
          pendingLabel: t("panels.dismissing"),
          testId: "button-confirm-dismiss",
        }}
        cancel={{ label: t("panels.cancel") }}
      >
        <p className="text-sm text-muted-foreground">{t("panels.markRequestDismissed")}</p>
        <div className="space-y-2">
          <Label htmlFor="dismiss-note">{t("panels.noteOptional")}</Label>
          <Textarea
            id="dismiss-note"
            placeholder={t("panels.reasonDismissal")}
            value={dismissNote}
            onChange={(e) => setDismissNote(e.target.value)}
            data-testid="input-dismiss-note"
          />
        </div>
      </FormDialog>
    </>
  );
}

function ReceiptVoucherNote({
  approveReq,
}: {
  approveReq: NonNullable<ReturnType<typeof useNotificationsCenterState>["approveReq"]>;
}) {
  const { tNode } = useModuleTranslation(panelsCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("panels.receiptVoucher", {
        destCompanyName: <strong>{approveReq.destCompanyName}</strong>,
        linkDestLedgerName: approveReq.linkDestLedgerName,
      })}
    </p>
  );
}
