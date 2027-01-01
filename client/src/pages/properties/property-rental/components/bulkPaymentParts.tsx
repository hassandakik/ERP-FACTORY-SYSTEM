import { NumericInput } from "@/components/ui/numeric-input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText as t } from "@/i18n/catalog/property-rental";
import type { ContractedUnit } from "../../propertyRentalUnitFilterModel";
import { fmtMoneyCurrency } from "../utils";

export type BulkPaymentResponse = {
  processed: number;
  results: Array<{
    contractId: number;
    paymentGroupId?: string;
    scheduled?: boolean;
    error?: string;
  }>;
};

/** Which contracts were paid and refused; `complete` is false when any item needs another try. */
export function bulkPaymentOutcome(data: BulkPaymentResponse) {
  const confirmed = data.results.filter((row) => !row.error && !!row.paymentGroupId);
  const failed = data.results.filter((row) => !!row.error);
  const allAnswered =
    confirmed.length + failed.length === data.results.length && data.processed === data.results.length;
  return { confirmed, failed, complete: failed.length === 0 && allAnswered };
}

export function bulkPaymentMessage(data: BulkPaymentResponse, paymentDate: string) {
  const { confirmed, failed, complete } = bulkPaymentOutcome(data);
  const count = String(confirmed.length);
  if (!complete) {
    return {
      title: t("property-rental.processedSomePaymentsNeed", { count }),
      description: failed.length
        ? t("property-rental.contract", { contractId: String(failed[0].contractId), error: String(failed[0].error) })
        : t("property-rental.notAllPaymentResults"),
      variant: "destructive" as const,
    };
  }
  return confirmed.every((row) => row.scheduled)
    ? {
        title: t("property-rental.paymentsScheduled"),
        description: t("property-rental.tenantSScheduledFor", { count, paymentDate: String(paymentDate) }),
      }
    : { title: t("property-rental.bulkPaymentRecorded"), description: t("property-rental.tenantSPaid", { count }) };
}

/** The amounts to start from: what each unit still owes. */
export function outstandingAmounts(units: ContractedUnit[]): Record<string, string> {
  return Object.fromEntries(
    units.map((u) => [String(u.contract.id), (u.outstanding ?? 0) > 0 ? String(u.outstanding) : ""])
  );
}

/** One amount to pay per selected unit. */
export function BulkPaymentUnitRows({
  units,
  amounts,
  setAmount,
  testIdPrefix,
}: {
  units: ContractedUnit[];
  amounts: Record<number, string>;
  setAmount: (contractId: number, amount: string) => void;
  testIdPrefix: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <tbody>
      {units.map((u, idx) => {
        const cId = u.contract.id;
        const outstanding = u.outstanding ?? 0;
        return (
          <tr key={u.id} className={`border-t ${idx % 2 === 0 ? "" : "bg-muted/30"}`}>
            <td className="px-3 py-2 font-mono text-xs font-bold">{u.unitNumber}</td>
            <td className="px-3 py-2">{u.contract.tenantName}</td>
            <td className="px-3 py-2 text-end tabular-nums text-muted-foreground">
              {fmtMoneyCurrency(u.contract.rentalAmount, u.contract.currency)}
            </td>
            <td
              className={`px-3 py-2 text-end tabular-nums font-semibold ${
                outstanding > 0
                  ? "text-destructive-soft-foreground"
                  : outstanding < 0
                    ? "text-success-soft-foreground"
                    : "text-muted-foreground"
              }`}
            >
              {outstanding !== null ? fmtMoneyCurrency(Math.abs(outstanding), u.contract?.currency) : "—"}
            </td>
            <td className="px-3 py-2 text-end">
              <NumericInput
                aria-label={t("property-rental.amountToPay2", { unitNumber: String(u.unitNumber) })}
                step="0.01"
                min="0"
                className="w-28 text-end ms-auto"
                value={amounts[cId] ?? ""}
                onChange={(e) => setAmount(cId, e.target.value)}
                data-testid={`input-${testIdPrefix}-bulk-amount-${u.id}`}
              />
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}
