import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { ErpField, ErpNativeSelect } from "@/erp-core";
import type { Period } from "./SupplierProfitReconciliationParts";
import type { useSupplierProfitReconciliationState } from "./useSupplierProfitReconciliationState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierProfitReviewCatalog } from "@/i18n/catalog/supplier-profit-review";

type ReviewState = ReturnType<typeof useSupplierProfitReconciliationState>;

/** Supplier, stock group and period of the review. */
export function SupplierProfitFilters({ state }: { state: ReviewState }) {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  const { supplierId, setSupplierId, groupId, setGroupId, period, setPeriod, options } = state;
  return (
    <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
      <ErpField id="profit-supplier" label={t("supplier-profit-review.supplier")}>
        {(control) => (
          <ErpNativeSelect
            {...control}
            value={supplierId}
            onChange={(event) => {
              setSupplierId(event.target.value);
              setGroupId("");
            }}
          >
            <option value="">{t("supplier-profit-review.selectSupplier")}</option>
            {options?.suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </ErpNativeSelect>
        )}
      </ErpField>
      <ErpField id="profit-stock-group" label={t("supplier-profit-review.stockGroup")}>
        {(control) => (
          <ErpNativeSelect {...control} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
            <option value="">{t("supplier-profit-review.allGroupsItemsReceived")}</option>
            {options?.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </ErpNativeSelect>
        )}
      </ErpField>
      <ErpField id="profit-period" label={t("supplier-profit-review.dateSelection")}>
        {(control) => (
          <ErpNativeSelect {...control} value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
            <option value="all">{t("supplier-profit-review.allTime")}</option>
            <option value="day">{t("supplier-profit-review.specificDay")}</option>
            <option value="month">{t("supplier-profit-review.specificMonth")}</option>
            <option value="year">{t("supplier-profit-review.specificYear")}</option>
            <option value="custom">{t("supplier-profit-review.customDateRange")}</option>
          </ErpNativeSelect>
        )}
      </ErpField>
      <PeriodInput state={state} />
    </CardContent>
  );
}

/** The input that matches the chosen kind of period; "all time" needs none. */
function PeriodInput({ state }: { state: ReviewState }) {
  const { t } = useModuleTranslation(supplierProfitReviewCatalog);
  const { period, day, setDay, month, setMonth, year, setYear, from, setFrom, to, setTo } = state;
  return (
    <>
      {period === "day" && (
        <ErpField id="profit-day" label={t("supplier-profit-review.day")}>
          {(control) => (
            <BrowseDateNavigation value={day} onChange={setDay} scopeKey="supplier-profit-day">
              <Input {...control} type="date" value={day} onChange={(event) => setDay(event.target.value)} />
            </BrowseDateNavigation>
          )}
        </ErpField>
      )}
      {period === "month" && (
        <ErpField id="profit-month" label={t("supplier-profit-review.month")}>
          {(control) => (
            <BrowseDateNavigation value={month} onChange={setMonth} scopeKey="supplier-profit-month" unit="month">
              <Input {...control} type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
            </BrowseDateNavigation>
          )}
        </ErpField>
      )}
      {period === "year" && (
        <ErpField id="profit-year" label={t("supplier-profit-review.year")}>
          {(control) => (
            <BrowseDateNavigation
              value={year}
              onChange={setYear}
              scopeKey="supplier-profit-year"
              unit="year"
              min="2000"
              max="2100"
            >
              <NumericInput
                {...control}
                min="2000"
                max="2100"
                value={year}
                onChange={(event) => setYear(event.target.value)}
              />
            </BrowseDateNavigation>
          )}
        </ErpField>
      )}
      {period === "custom" && (
        <div className="flex items-end">
          <ReportPeriodFilter
            value={{ fromDate: from, toDate: to, preset: "custom" }}
            onChange={(v) => {
              setFrom(v.fromDate);
              setTo(v.toDate);
            }}
            data-testid="profit-custom-period"
          />
        </div>
      )}
    </>
  );
}
