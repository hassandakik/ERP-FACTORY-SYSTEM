import { Button } from "@/components/ui/button";
import type { SplitVoucherPlan } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { formatDate } from "@/lib/format/dates";
import { voidAsync } from "@/lib/voidAsync";
import { formatUsd } from "@/lib/moneyDisplay";
import { voidAsync } from "@/lib/voidAsync";
import { confirmAction } from "@/components/ConfirmHost";

export function SplitVoucherHistory({
  plans,
  pending,
  cancel,
}: {
  plans: SplitVoucherPlan[];
  pending: boolean;
  cancel: (id: number) => void;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="space-y-3">
      <h3 className="font-medium">{t("vouchers.splitSavedPlans")}</h3>
      {plans.length === 0 && <p className="text-sm text-muted-foreground">{t("vouchers.splitNoPlans")}</p>}
      {plans.map((plan) => (
        <details key={plan.id} className="rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            {plan.input.description}
            {" · "}
            {formatUsd(plan.input.total)}
            {" · "}
            {plan.cancelled
              ? t("vouchers.cancelled")
              : plan.nextRunDate
                ? t("vouchers.splitNextDate", { date: formatDate(plan.nextRunDate) })
                : t("vouchers.splitCompleted")}
          </summary>
          {plan.upfrontVoucherId && (
            <p className="my-2 text-sm">{t("vouchers.splitUpfrontReference", { id: plan.upfrontVoucherId })}</p>
          )}
          {plan.lastError && (
            <p className="my-2 text-sm text-destructive" role="alert">
              {plan.lastError}
            </p>
          )}
          <div className="max-h-48 overflow-auto divide-y text-sm">
            {plan.periods.map((period) => (
              <div key={period.date} className="flex justify-between gap-2 py-2">
                <span>{formatDate(period.date)}</span>
                <span>{formatUsd(period.amount)}</span>
                <span>
                  {period.voucherNumber ?? (plan.cancelled ? t("vouchers.cancelled") : t("vouchers.splitPending"))}
                </span>
              </div>
            ))}
          </div>
          {plan.nextRunDate && !plan.cancelled && (
            <Button
              className="mt-2"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={voidAsync(async () => {
                if (
                  await confirmAction({
                    title: t("vouchers.splitCancelRemaining"),
                    description: t("vouchers.splitCancelConfirm"),
                  })
                )
                  cancel(plan.id);
              })}
            >
              {t("vouchers.splitCancelRemaining")}
            </Button>
          )}
        </details>
      ))}
    </div>
  );
}
