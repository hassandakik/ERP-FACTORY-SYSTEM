import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { formatDate } from "@/lib/format/dates";
import { formatUsd } from "@/lib/moneyDisplay";
import { SplitVoucherHistory } from "./SplitVoucherHistory";
import type { SplitVoucherFormModel } from "./useSplitVoucherForm";

export function SplitVoucherSection({ model, pending = false }: { model: SplitVoucherFormModel; pending?: boolean }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const id = useId();
  if (!model.allowed && !model.enabled) return null;
  return (
    <section className="space-y-3 rounded-lg border p-3" data-testid="split-voucher-inline">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {!model.editId && (
          <Label htmlFor={id} className="flex items-center gap-2">
            <Switch
              id={id}
              checked={model.enabled}
              disabled={pending || model.save.isPending}
              onCheckedChange={model.setEnabled}
              data-testid="split-monthly-toggle"
            />
            {t("vouchers.splitMonthly")}
          </Label>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => model.setHistory(!model.history)}
          aria-expanded={model.history}
        >
          {t(model.editId ? "vouchers.splitLinkedSchedules" : "vouchers.splitSavedPlans")}
        </Button>
      </div>
      {(model.enabled || model.history) && model.workspace.isError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("vouchers.splitLoadFailed")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={model.workspace.isFetching}
            onClick={() => void model.workspace.refetch()}
          >
            {t("vouchers.tryAgain")}
          </Button>
        </div>
      ) : (
        <>
          {model.enabled && <SplitScheduleControls model={model} />}
          {model.history && <ScheduleHistory model={model} />}
        </>
      )}
    </section>
  );
}

function SplitScheduleControls({ model }: { model: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { workspace, mode, setMode, startDate, setStart, endDate, setEnd, months, setMonths } = model;
  const custom = mode === "prepaid" && !model.coverageMonths;
  const duration = custom ? months : model.periods.length || months;
  const durationOptions = [...new Set([1, 2, 3, 4, 5, 6, 9, 12, 18, 24, 36, 48, 60, 120, duration])].sort(
    (a, b) => a - b
  );
  if (!workspace.data) return <p>{t("vouchers.loading")}</p>;
  return (
    <fieldset disabled={model.save.isPending} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Label className="space-y-1">
          {t("vouchers.splitMode")}
          <Select
            value={mode}
            onValueChange={(v) => setMode(v === "prepaid" ? "prepaid" : "scheduled")}
            disabled={model.save.isPending}
          >
            <SelectTrigger data-testid="split-monthly-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prepaid">{t("vouchers.splitPayNow")}</SelectItem>
              <SelectItem value="scheduled">
                {t(model.voucherType === "Payment" ? "vouchers.splitScheduled" : "vouchers.splitMonthlyJournals")}
              </SelectItem>
            </SelectContent>
          </Select>
        </Label>
        <Label className="space-y-1">
          {t("vouchers.splitDuration")}
          <Select value={custom ? "custom" : String(duration)} onValueChange={(v) => setMonths(Number(v))} disabled={model.save.isPending}>
            <SelectTrigger data-testid="split-monthly-duration">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {custom && <SelectItem value="custom" disabled>{t("vouchers.splitCustomRange")}</SelectItem>}
              {durationOptions.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {t("vouchers.splitMonths", { count: n })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
        <Label className="space-y-1">
          {t("vouchers.splitStart")}
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStart(e.target.value)}
            data-testid="split-start-date"
          />
        </Label>
        <Label className="space-y-1">
          {t("vouchers.splitEnd")}
          <Input
            type="date"
            min={startDate}
            value={endDate}
            onChange={(e) => setEnd(e.target.value)}
            data-testid="split-end-date"
          />
        </Label>
      </div>
      {mode === "prepaid" && <PrepaidAccountPicker model={model} />}
      {mode === "prepaid" && (
        <p className="text-sm">
          {t(custom ? "vouchers.splitCustomHelp" : "vouchers.splitCoverageHelp")}
        </p>
      )}
      <SplitPostingPreview model={model} />
      {mode === "prepaid" && model.periods.length > 0 && model.source.date > model.periods[0].date ? (
        <p className="text-sm text-destructive" role="alert">
          {t("vouchers.splitDateConflict", { date: formatDate(model.periods[0].date) })}
        </p>
      ) : !model.canSave && (
        <p className="text-sm text-muted-foreground" role="status">
          {t("vouchers.splitEditorInvalid")}
        </p>
      )}
    </fieldset>
  );
}

function PrepaidAccountPicker({ model }: { model: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const assets = model.workspace.data?.ledgers.filter((a) => a.accountType === "Asset") ?? [];
  return (
    <div className="space-y-1">
      <Label>{t("vouchers.splitAsset")}</Label>
      <UnifiedAccountPicker
        value={model.prepaid}
        onChange={model.setPrepaid}
        options={[
          { value: "auto", name: t("vouchers.splitAutoPrepaidAccount") },
          ...assets.map((a) => ({ value: String(a.id), name: a.name })),
        ]}
        disabled={model.save.isPending}
        testId="split-prepaid-account"
        ariaLabel={t("vouchers.splitAsset")}
      />
    </div>
  );
}

function SplitPostingPreview({ model }: { model: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { mode, periods, source, voucherType } = model;
  const type =
    mode === "scheduled" && voucherType === "Payment" ? t("vouchers.paymentVoucher") : t("vouchers.journalVoucher");
  return (
    <div className="rounded-md border bg-muted/20 p-3 space-y-2">
      <div className="flex justify-between gap-2 font-medium text-sm">
        <span>{t("vouchers.splitPostingPreview")}</span>
        <span>
          {periods.length ? formatUsd(periods[0].amount) : "—"} / {t("vouchers.splitMonth")}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(mode === "prepaid" ? "vouchers.splitPrepaidHelp" : "vouchers.splitMonthlyHelp")}
      </p>
      {periods.length > 0 && (
        <div className="max-h-56 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("vouchers.date")}</TableHead>
                <TableHead>{t("vouchers.voucherType")}</TableHead>
                <TableHead className="text-end">{t("vouchers.amount")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mode === "prepaid" && (
                <TableRow>
                  <TableCell>{formatDate(source.date)}</TableCell>
                  <TableCell>{t("vouchers.splitUpfront")}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatUsd(source.total)}</TableCell>
                </TableRow>
              )}
              {periods.map((p) => (
                <TableRow key={p.date}>
                  <TableCell>{formatDate(p.date)}</TableCell>
                  <TableCell>{type}</TableCell>
                  <TableCell className="text-end tabular-nums">{formatUsd(p.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex justify-between text-sm font-medium">
        <span>{t("vouchers.splitTotal")}</span>
        <span>{periods.length ? formatUsd(source.total) : "—"}</span>
      </div>
    </div>
  );
}

function ScheduleHistory({ model }: { model: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const plans = model.workspace.data?.plans;
  if (!plans) return <p>{t("vouchers.loading")}</p>;
  const linked = model.editId
    ? plans.filter(
        (p) => p.upfrontVoucherId === model.editId || p.periods.some((row) => row.voucherId === model.editId)
      )
    : plans;
  return (
    <SplitVoucherHistory plans={linked} pending={model.cancel.isPending} cancel={(id) => model.cancel.mutate(id)} />
  );
}
