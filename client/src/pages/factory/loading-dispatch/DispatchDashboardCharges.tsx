import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { Badge } from "@/components/ui/badge";
import { type Overview } from "./FactoryDispatchOrderDashboardTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { formatUsd } from "@/lib/moneyDisplay";

type Charge = Overview["charges"][number];
const chargeColumns = defineLoadedTableColumns(
  ["name", "kind", "status", "trip"] as const,
  labelSet(
    {
      name: "factory-loading.charge",
      kind: "factory-loading.type",
      status: "factory-loading.status",
      trip: "factory-loading.trip",
    },
    factoryLoadingText
  ),
  { name: "text", kind: "text", status: "text", trip: "text" },
  {
    name: (r: Charge) => r.name,
    kind: (r: Charge) => (r.kind === "ORDER" ? factoryLoadingText("factory-loading.originalOrder") : r.kind),
    status: (r: Charge) => r.status,
    trip: (r: Charge) =>
      r.dispatchNumber === null
        ? factoryLoadingText("factory-loading.parentLoading")
        : factoryLoadingText("factory-loading.trip2", { dispatchNumber: String(r.dispatchNumber) }),
  }
);
export function DispatchDashboardCharges({
  value,
  label,
  filterScope,
  canFilter,
}: {
  value: Overview;
  label: (status: string) => string;
  filterScope: string;
  canFilter: boolean;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const rules = useToolbarColumnRules(
    canFilter ? value.charges : [],
    chargeColumns,
    JSON.stringify([filterScope, canFilter]),
    "dispatch-overview-charges",
    t("factory-loading.chargeColumnFilters")
  );
  const shown = canFilter ? rules.filteredRows : value.charges;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t("factory-loading.billableTripChargesAnd")}</p>
      {rules.controls}
      {!shown.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          {rules.active ? t("factory-loading.noMatchingCharges") : t("factory-loading.noChargesRecorded")}
        </p>
      )}
      {shown.map((c) => (
        <div
          key={c.kind + "-" + c.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{c.name}</p>
              <Badge variant="outline">{c.kind === "ORDER" ? t("factory-loading.originalOrder") : label(c.kind)}</Badge>
              <Badge variant="secondary">{label(c.status)}</Badge>
            </div>
            <p className="mt-1 text-muted-foreground">
              {c.dispatchNumber === null
                ? t("factory-loading.parentLoading")
                : t("factory-loading.trip2", { dispatchNumber: String(c.dispatchNumber) })}{" "}
              ·
              {c.accountCode
                ? " " + c.accountCode + " — " + (c.accountName ?? "")
                : ` ${t("factory-loading.ledgerAccountMissing")}`}
              {c.offsetAccountCode
                ? ` ${t("factory-loading.offset", { offsetAccountCode: String(c.offsetAccountCode) })}`
                : ""}
              {c.postedVoucherId
                ? ` ${t("factory-loading.voucher", { postedVoucherId: String(c.postedVoucherId) })}`
                : ""}
            </p>
          </div>
          <strong className="font-mono text-sm">
            {c.kind === "DISCOUNT" ? "− " : ""}
            {formatUsd(c.amount)}
          </strong>
        </div>
      ))}
      <TripBillableSection value={value} />
    </div>
  );
}

function TripBillableSection({ value }: { value: Overview }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 text-xs sm:grid-cols-4">
      <div>
        <p className="text-muted-foreground">{t("factory-loading.tripBillable")}</p>
        <strong>{formatUsd(value.summary.billableCharges)}</strong>
      </div>
      <div>
        <p className="text-muted-foreground">{t("factory-loading.tripDiscounts")}</p>
        <strong>{formatUsd(value.summary.discounts)}</strong>
      </div>
      <div>
        <p className="text-muted-foreground">{t("factory-loading.originalOrderCharges")}</p>
        <strong>{formatUsd(value.summary.originalOrderCharges)}</strong>
      </div>
      <div>
        <p className="text-muted-foreground">{t("factory-loading.postedInternalExpenses")}</p>
        <strong>{formatUsd(value.summary.internalExpenses)}</strong>
      </div>
    </div>
  );
}
