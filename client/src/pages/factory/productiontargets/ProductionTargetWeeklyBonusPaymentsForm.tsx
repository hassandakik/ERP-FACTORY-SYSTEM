import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./ProductionTargetWeeklyBonusPaymentsPanel.tsx
import { Download } from "lucide-react";
import { CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import {
  ProductionTargetWeeklyBonusPaymentsPanelSection,
  usd,
} from "./useProductionTargetWeeklyBonusPaymentsPanelState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { useProductionTargetWeeklyBonusPaymentsPanelState } from "./useProductionTargetWeeklyBonusPaymentsPanelState";
import type { WeeklyRow } from "@/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsTable";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function ProductionTargetWeeklyBonusPaymentsForm({
  start,
  setStart,
  setSelected,
  setAudit,
  end,
  setEnd,
  paymentDate,
  setPaymentDate,
  cashAccounts,
  accountId,
  setAccountId,
  valid,
  error,
  accountError,
  payable,
  allSelected,
  chosen,
  total,
  data,
  rows,
  exporting,
  download,
  reconcile,
  recordChanges,
  canPay,
  payment,
  setConfirmOpen,
  isLoading,
  selected,
  setReversalDate,
  setReverseRow,
  audit,
}: {
  start: string;
  setStart: Dispatch<SetStateAction<string>>;
  setSelected: Dispatch<SetStateAction<number[]>>;
  setAudit: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["setAudit"];
  end: string;
  setEnd: Dispatch<SetStateAction<string>>;
  paymentDate: string;
  setPaymentDate: Dispatch<SetStateAction<string>>;
  cashAccounts: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["cashAccounts"];
  accountId: string;
  setAccountId: Dispatch<SetStateAction<string>>;
  valid: boolean;
  error: Error | null;
  accountError: Error | null;
  payable: WeeklyRow[];
  allSelected: boolean;
  chosen: WeeklyRow[];
  total: number;
  data: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["data"];
  rows: WeeklyRow[];
  exporting: boolean;
  download: () => Promise<void>;
  reconcile: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["reconcile"];
  recordChanges: ExistingRecordChangeAccess;
  canPay: boolean;
  payment: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["payment"];
  setConfirmOpen: Dispatch<SetStateAction<boolean>>;
  isLoading: boolean;
  selected: number[];
  setReversalDate: Dispatch<SetStateAction<string>>;
  setReverseRow: Dispatch<SetStateAction<WeeklyRow | null>>;
  audit: ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["audit"];
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <CardContent className="space-y-4 pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("factory-production.fromWeekMonday")}
          <Input
            type="date"
            aria-label={t("factory-production.weeklyBonusFromMonday")}
            className="w-full sm:w-[168px]"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setSelected([]);
              setAudit(null);
            }}
          />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("factory-production.toWeekMonday")}
          <Input
            type="date"
            aria-label={t("factory-production.weeklyBonusToMonday")}
            className="w-full sm:w-[168px]"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setSelected([]);
              setAudit(null);
            }}
          />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("factory-production.paymentDate")}
          <Input
            type="date"
            aria-label={t("factory-production.weeklyBonusPaymentDate")}
            className="w-full sm:w-[168px]"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
          />
        </label>
        <label className="min-w-[220px] flex-1 space-y-1 text-xs text-muted-foreground">
          {t("factory-production.payFromCashBank")}
          <UnifiedAccountPicker
            options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
            value={accountId}
            onChange={setAccountId}
            placeholder={t("factory-production.selectCashBankAccount")}
            ariaLabel={t("factory-production.weeklyBonusPayingAccount")}
          />
        </label>
      </div>
      {!valid && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("factory-production.chooseMondayStartEnd")}
        </ErrorText>
      )}
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {(error as Error).message}
        </ErrorText>
      )}
      {accountError && (
        <ErrorText role="alert" className="text-xs text-destructive">
          {(accountError as Error).message}
        </ErrorText>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!payable.length}
          onClick={() => setSelected(allSelected ? [] : payable.map((r) => Number(r.reviewId)))}
        >
          {allSelected ? t("factory-production.clearSelection") : t("factory-production.selectAllApprovedUnpaid")}
        </Button>
        <strong className="ms-auto tabular-nums">
          {tNode("factory-production.selected2", { count: chosen.length, usd: usd(total) })}
        </strong>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!data || !rows.length || exporting}
          onClick={() => {
            void download();
          }}
        >
          <Download className="me-1 h-4 w-4" />{" "}
          {exporting ? t("factory-production.exporting") : t("factory-production.exportExcel")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!valid || reconcile.isPending}
          onClick={() => reconcile.mutate()}
        >
          {reconcile.isPending ? t("factory-production.checkingLedger") : t("factory-production.verifyAccounting")}
        </Button>
        {recordChanges.allowed && (
          <Button type="button" disabled={!canPay || payment.isPending} onClick={() => setConfirmOpen(true)}>
            {t("factory-production.reviewAndPost")}
          </Button>
        )}
      </div>
      <ProductionTargetWeeklyBonusPaymentsPanelSection
        isLoading={isLoading}
        recordChanges={recordChanges}
        rows={rows}
        selected={selected}
        setConfirmOpen={setConfirmOpen}
        setReversalDate={setReversalDate}
        setReverseRow={setReverseRow}
        setSelected={setSelected}
      />
      {audit && (
        <div className="rounded-md border p-3 text-sm" data-testid="weekly-bonus-reconciliation">
          <AccountingReconciliationPassedNote audit={audit} />
          {audit.paymentCount === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{t("factory-production.noPaymentsExistIn")}</p>
          )}
          {audit.discrepancies.length > 0 && (
            <div className="mt-2 max-h-36 overflow-y-auto text-xs text-destructive">
              {audit.discrepancies.map((x) => (
                <p key={x.paymentId}>
                  {tNode("factory-production.paymentWorker", {
                    paymentId: x.paymentId,
                    workerId: x.workerId,
                    weekStart: x.weekStart,
                    issues: x.issues.join(", "),
                  })}
                </p>
              ))}
            </div>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{t("factory-production.readOnlyValidationAnomalies")}</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("factory-production.paymentIsASeparate")}</p>
    </CardContent>
  );
}

function AccountingReconciliationPassedNote({
  audit,
}: {
  audit: NonNullable<ReturnType<typeof useProductionTargetWeeklyBonusPaymentsPanelState>["audit"]>;
}) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <p className="font-medium">
      {tNode("factory-production.accountingReconciliationPassed", {
        passed: audit.passed,
        failed: audit.failed,
        paymentCount: audit.paymentCount,
      })}
    </p>
  );
}
