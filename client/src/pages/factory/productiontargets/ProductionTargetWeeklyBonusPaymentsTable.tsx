// Extracted from ./useProductionTargetWeeklyBonusPaymentsPanelState.tsx
import { Banknote, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { localDateStr } from "../factoryProductionTargetsModel";
import type { WeeklyBonusPaymentExportRow } from "./weeklyBonusPaymentsExcel";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

export type WeeklyRow = WeeklyBonusPaymentExportRow & {
  paymentStatus: "POSTED" | "REVERSED" | null;
  paymentId: number | string | null;
  cashAccountId: number | null;
};

export const usd = (v: string | number) => Number(v).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function ProductionTargetWeeklyBonusPaymentsTable({
  isLoading,
  rows,
  selected,
  setSelected,
  recordChanges,
  setConfirmOpen,
  setReverseRow,
  setReversalDate,
}: {
  isLoading: boolean;
  rows: WeeklyRow[];
  selected: number[];
  setSelected: Dispatch<SetStateAction<number[]>>;
  recordChanges: ExistingRecordChangeAccess;
  setConfirmOpen: Dispatch<SetStateAction<boolean>>;
  setReverseRow: Dispatch<SetStateAction<WeeklyRow | null>>;
  setReversalDate: Dispatch<SetStateAction<string>>;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="overflow-x-auto rounded-md border">
      <MobileCardsTable className="w-full text-sm">
        <Select2Section />
        <tbody>
          {isLoading && (
            <tr>
              <td colSpan={7} className="px-3 py-5 text-center">
                <Loader2 className="inline h-4 w-4 animate-spin" /> {t("factory-production.loadingWeeklyApprovals")}
              </td>
            </tr>
          )}
          {!isLoading && !rows.length && (
            <tr>
              <td colSpan={7} className="px-3 py-5 text-center text-muted-foreground">
                {t("factory-production.noReviewedWeeklyBonuses")}
              </td>
            </tr>
          )}
          {rows.map((r) => {
            const unpaid = r.decisionStatus === "approved" && !r.paymentStatus && Number(r.approvedAmount) > 0;
            return (
              <tr key={String(r.reviewId)} className="border-t align-top">
                <td className="px-3 py-2">
                  <Checkbox
                    disabled={!unpaid}
                    checked={selected.includes(Number(r.reviewId))}
                    aria-label={t("factory-production.selectWeeklyPaymentFor", { workerName: String(r.workerName) })}
                    onCheckedChange={(checked) =>
                      setSelected((prior) =>
                        checked
                          ? [...new Set([...prior, Number(r.reviewId)])]
                          : prior.filter((id) => id !== Number(r.reviewId))
                      )
                    }
                  />
                </td>
                <td className="px-3 py-2">
                  <p className="font-medium">{r.workerName}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.weekStart} – {r.weekEnd}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {(r.snapshot?.categories ?? []).map((c) => c.categoryLabel + " " + c.creditedBales).join(" · ")}
                  </p>
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {r.targetBales} / {r.creditedBales}
                </td>
                <td className="px-3 py-2 text-end font-semibold tabular-nums">{usd(r.approvedAmount)}</td>
                <td className="px-3 py-2">{renderPaymentStatus(r)}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {r.paymentDate
                    ? r.paymentDate + " · " + (r.cashAccountName ?? "")
                    : t("factory-production.notPosted")}
                  {r.voucherId && <p>{tNode("factory-production.voucher2", { voucherId: r.voucherId })}</p>}
                </td>
                <td className="px-3 py-2 text-end">
                  {recordChanges.allowed && unpaid && (
                    <Button
                      type="button"
                      size="sm"
                      data-testid={"pay-weekly-production-bonus-" + r.reviewId}
                      onClick={() => {
                        setSelected([Number(r.reviewId)]);
                        setConfirmOpen(true);
                      }}
                    >
                      <Banknote className="me-1 h-3.5 w-3.5" /> {t("factory-production.pay2")}
                    </Button>
                  )}
                  {recordChanges.allowed && r.paymentStatus === "POSTED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReverseRow(r);
                        setReversalDate(localDateStr(new Date()));
                      }}
                    >
                      <RotateCcw className="me-1 h-3.5 w-3.5" /> {t("factory-production.reverse")}
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

function Select2Section() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <thead className="bg-muted/40 text-start">
      <tr>
        <th className="px-3 py-2">{t("factory-production.select2")}</th>
        <th className="px-3 py-2">{t("factory-production.workerWeek")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.targetCredited")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.approvedUsd")}</th>
        <th className="px-3 py-2">{t("factory-production.reviewPayment")}</th>
        <th className="px-3 py-2">{t("factory-production.accountVoucher")}</th>
        <th className="px-3 py-2 text-end">{t("factory-production.correction")}</th>
      </tr>
    </thead>
  );
}

function renderPaymentStatus(r: WeeklyRow) {
  return (
    <Badge variant={r.paymentStatus === "POSTED" ? "default" : "secondary"}>
      {r.paymentStatus === "POSTED" ? (
        <FactoryProductionMessage k="factory-production.paid" />
      ) : r.paymentStatus === "REVERSED" ? (
        <FactoryProductionMessage k="factory-production.reversedLocked" />
      ) : r.decisionStatus === "rejected" ? (
        <FactoryProductionMessage k="factory-production.rejected" />
      ) : (
        <FactoryProductionMessage k="factory-production.approvedUnpaid" />
      )}
    </Badge>
  );
}
