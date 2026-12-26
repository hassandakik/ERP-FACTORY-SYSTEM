// Extracted from ./ProductionTargetWeeklyBonusPaymentsPanel.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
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
  return (
    <CardContent className="space-y-4 pt-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-xs text-muted-foreground">
          From week (Monday)
          <Input
            type="date"
            aria-label="Weekly bonus from Monday"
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
          To week (Monday)
          <Input
            type="date"
            aria-label="Weekly bonus to Monday"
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
          Payment date
          <Input
            type="date"
            aria-label="Weekly bonus payment date"
            className="w-full sm:w-[168px]"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
          />
        </label>
        <label className="min-w-[220px] flex-1 space-y-1 text-xs text-muted-foreground">
          Pay from Cash / Bank (USD)
          <UnifiedAccountPicker
            options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
            value={accountId}
            onChange={setAccountId}
            placeholder="Select Cash / Bank account"
            ariaLabel="Weekly bonus paying account"
          />
        </label>
      </div>
      {!valid && (
        <p role="alert" className="text-sm text-destructive">
          Choose Monday start/end weeks, up to one year apart.
          <ErrorHelpButton />
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {(error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {accountError && (
        <p role="alert" className="text-xs text-destructive">
          {(accountError as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!payable.length}
          onClick={() => setSelected(allSelected ? [] : payable.map((r) => Number(r.reviewId)))}
        >
          {allSelected ? "Clear selection" : "Select all approved / unpaid"}
        </Button>
        <strong className="ms-auto tabular-nums">
          {chosen.length} selected · {usd(total)}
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
          <Download className="me-1 h-4 w-4" /> {exporting ? "Exporting…" : "Export Excel"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!valid || reconcile.isPending}
          onClick={() => reconcile.mutate()}
        >
          {reconcile.isPending ? "Checking ledger…" : "Verify accounting"}
        </Button>
        {recordChanges.allowed && (
          <Button type="button" disabled={!canPay || payment.isPending} onClick={() => setConfirmOpen(true)}>
            Review and Post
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
          <p className="font-medium">
            Accounting reconciliation: {audit.passed} passed, {audit.failed} exceptions across {audit.paymentCount}{" "}
            posted/reversed claims.
          </p>
          {audit.paymentCount === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              No payments exist in the selected weeks; a zero-claim check does not certify posting.
            </p>
          )}
          {audit.discrepancies.length > 0 && (
            <div className="mt-2 max-h-36 overflow-y-auto text-xs text-destructive">
              {audit.discrepancies.map((x) => (
                <p key={x.paymentId}>
                  Payment #{x.paymentId} · worker #{x.workerId} · {x.weekStart}: {x.issues.join(", ")}
                </p>
              ))}
            </div>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Read-only validation; anomalies require manual investigation. CI and live database integration tests are
            separate certification requirements.
          </p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Payment is a separate financial confirmation after immutable weekly approval. A reversed worker/week can never
        be automatically paid again.
      </p>
    </CardContent>
  );
}
