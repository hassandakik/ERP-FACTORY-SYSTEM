import { PageHeader } from "@/components/PageHeader";
import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./TicketManagement.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { categories, categoryLabel, priorities, useTicketFormState } from "./useTicketFormState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog } from "@/i18n/catalog/tickets";

export function TicketForm(props: {
  onCreated: (id: number, warning?: string) => void;
  onCancel: () => void;
  sourceMode: "erp" | "factory";
}) {
  const { t } = useModuleTranslation(ticketsCatalog);
  const {
    assignedTo,
    category,
    create,
    description,
    error,
    initialEvidence,
    onCancel,
    priority,
    reportedUserId,
    setAssignedTo,
    setCategory,
    setDescription,
    setInitialEvidence,
    setPriority,
    setReportedUserId,
    setTitle,
    setVoucherId,
    setVoucherLabel,
    setVoucherQ,
    submit,
    title,
    users,
    voucherId,
    voucherLabel,
    voucherQ,
    vouchers,
  } = useTicketFormState(props);
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title={t("tickets.createTicket2")} subtitle={t("tickets.assignAProblemTo")} onBack={onCancel} />
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={submit} className="space-y-4">
            <label className="block space-y-1 text-sm font-medium">
              {t("tickets.ticketTitle")}
              <Input
                required
                minLength={3}
                maxLength={240}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("tickets.whatNeedsToBe")}
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium">
                {t("tickets.issueType")}
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="w-full min-w-0 text-sm" aria-label={t("tickets.issueType")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c} value={c}>
                        {categoryLabel(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="block space-y-1 text-sm font-medium">
                {t("tickets.priority")}
                <Select value={priority} onValueChange={(value) => setPriority(value as typeof priority)}>
                  <SelectTrigger className="w-full min-w-0 text-sm" aria-label={t("tickets.priority")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {priorities.map((p) => (
                      <SelectItem key={p} value={p}>
                        {t(`tickets.priorityOption.${p}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <label className="block space-y-1 text-sm font-medium">
              {t("tickets.assignToEmployee")}
              <Select
                value={assignedTo || "__none__"}
                onValueChange={(value) => setAssignedTo(value === "__none__" ? "" : value)}
                required
              >
                <SelectTrigger className="w-full min-w-0 text-sm" aria-label={t("tickets.assignToEmployee")}>
                  <SelectValue placeholder={t("tickets.selectEmployee")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("tickets.selectEmployee")}</SelectItem>
                  {users.data?.users.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.username}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="block space-y-1 text-sm font-medium">
              {t("tickets.employeeAssociatedWithReported")}
              <Select
                value={reportedUserId || "__none__"}
                onValueChange={(value) => setReportedUserId(value === "__none__" ? "" : value)}
              >
                <SelectTrigger
                  className="w-full min-w-0 text-sm"
                  aria-label={t("tickets.employeeAssociatedWithReported2")}
                >
                  <SelectValue placeholder={t("tickets.notSpecifiedSystemIssue")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("tickets.notSpecifiedSystemIssue")}</SelectItem>
                  {users.data?.users.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.username}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            {users.isError && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {t("tickets.unableToLoadEmployees")}
              </ErrorText>
            )}
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="ticket-voucher-search">
                {t("tickets.linkedVoucherOptional")}
              </label>
              {voucherId ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
                  <span className="min-w-0 flex-1 break-all">{voucherLabel}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setVoucherId(undefined);
                      setVoucherLabel("");
                      setVoucherQ("");
                    }}
                  >
                    {t("tickets.remove")}
                  </Button>
                </div>
              ) : (
                <>
                  <Input
                    id="ticket-voucher-search"
                    placeholder={t("tickets.searchVoucherNumberMinimum")}
                    value={voucherQ}
                    onChange={(e) => setVoucherQ(e.target.value)}
                  />
                  {voucherQ.length >= 2 && (
                    <div
                      className="max-h-44 space-y-1 overflow-auto rounded-md border p-1"
                      aria-label={t("tickets.matchingVouchers")}
                    >
                      {vouchers.isLoading && <p className="p-2 text-sm">{t("tickets.searching")}</p>}
                      {vouchers.isError && (
                        <p className="p-2 text-sm text-muted-foreground">{t("tickets.voucherSearchUnavailableOr")}</p>
                      )}
                      {vouchers.data?.records.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          className="block w-full rounded p-2 text-start text-sm hover:bg-muted"
                          onClick={() => {
                            setVoucherId(v.id);
                            setVoucherLabel(`${v.reference} — ${v.type}`);
                          }}
                        >
                          {v.reference} — {v.type}
                        </button>
                      ))}
                      {vouchers.data?.records.length === 0 && (
                        <p className="p-2 text-sm text-muted-foreground">{t("tickets.noMatchingVouchers")}</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="space-y-2">
              <span className="block text-sm font-medium">{t("tickets.photoOrEvidenceOptional")}</span>
              <p className="text-xs text-muted-foreground">{t("tickets.selectAPhotoNow")}</p>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
                  {t("tickets.takePhoto")}
                  <input
                    aria-label={t("tickets.takeInitialTicketPhoto")}
                    type="file"
                    capture="environment"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => setInitialEvidence(e.target.files?.[0] ?? null)}
                  />
                </label>
                <label className="inline-flex min-h-10 cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
                  {t("tickets.chooseFile")}
                  <input
                    aria-label={t("tickets.selectInitialTicketEvidence")}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="sr-only"
                    onChange={(e) => setInitialEvidence(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              {initialEvidence && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 break-all">{initialEvidence.name}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setInitialEvidence(null)}>
                    {t("tickets.remove")}
                  </Button>
                </div>
              )}
            </div>
            <label className="block space-y-1 text-sm font-medium">
              {t("tickets.describeTheIssue")}
              <Textarea
                required
                minLength={3}
                maxLength={10000}
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("tickets.explainTheMistakeAnd")}
              />
            </label>
            {error && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {error}
              </ErrorText>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={onCancel}>
                {t("tickets.cancel")}
              </Button>
              <Button type="submit" disabled={create.isPending || !assignedTo}>
                {create.isPending ? t("tickets.creating") : t("tickets.createTicket3")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
