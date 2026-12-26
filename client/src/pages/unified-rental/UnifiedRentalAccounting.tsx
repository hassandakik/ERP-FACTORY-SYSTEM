import { ErrorText } from "@/components/error-help/ErrorText";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { UnifiedRentalAccountingCardSection, UnifiedRentalAccountingSection } from "./useUnifiedRentalAccountingState";
import { UnifiedRentalAccountingHeader } from "./UnifiedRentalAccountingHeader";
import { useUnifiedRentalAccountingData } from "./useUnifiedRentalAccountingData";
import { unifiedRentalPaymentColumns } from "./UnifiedRentalPaymentRow";
import { DataTable } from "@/components/ui/data-table";
import { UnifiedRentalExpenseRow } from "./UnifiedRentalExpenseRow";
import { UnifiedRentalPeriodsCard } from "./UnifiedRentalPeriodsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedRentalCatalog, unifiedRentalText } from "@/i18n/catalog/unified-rental";

type RentalDetail = NonNullable<ReturnType<typeof useUnifiedRentalAccountingData>["detail"]["data"]>;

/** Label and value of each rent total tile, in display order. */
function rentalTotalsTiles(data: RentalDetail): Array<[string, string]> {
  return [
    [unifiedRentalText("unified-rental.dueRentNative"), data.totals.expectedDue],
    [unifiedRentalText("unified-rental.postedRentApplied"), data.totals.postedAgainstDue],
    [
      data.perspective === "LANDLORD"
        ? unifiedRentalText("unified-rental.rentReceivable")
        : unifiedRentalText("unified-rental.rentPayable"),
      data.totals.outstanding,
    ],
    [unifiedRentalText("unified-rental.advanceRent"), data.totals.advanceFuturePeriods],
    [unifiedRentalText("unified-rental.scheduledNotPosted"), data.totals.scheduledNotPosted],
    [unifiedRentalText("unified-rental.expensesAllocatedUsd"), data.totals.maintenanceExpensesBaseUsd],
    [unifiedRentalText("unified-rental.depositPledge"), data.totals.depositPledgeNative],
    [unifiedRentalText("unified-rental.depositBookEvidence"), data.totals.depositBalanceEvidenceUsd],
  ] as Array<[string, string]>;
}

/** Title of the posted payments. */
function PostedPaymentsHeader() {
  const { t } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <CardHeader>
      <CardTitle>{t("unified-rental.postedScheduledPaymentAllocati")}</CardTitle>
    </CardHeader>
  );
}

export default function UnifiedRentalAccounting() {
  const { t, tNode } = useModuleTranslation(unifiedRentalCatalog);
  const unifiedRentalAccountingData = useUnifiedRentalAccountingData();
  const {
    amount,
    asOf,
    category,
    detail,
    id,
    list,
    note,
    post,
    setAmount,
    setAsOf,
    setCategory,
    setId,
    setNote,
    setRequestId,
    setShowPayments,
    setVoucher,
    showPayments,
    voidLink,
    voucher,
    voucherLink,
  } = unifiedRentalAccountingData;
  return (
    <div className="p-3 sm:p-5 space-y-5" data-testid="unified-rental-accounting">
      <UnifiedRentalAccountingHeader detail={detail} asOf={asOf} showPayments={showPayments} />
      <UnifiedRentalAccountingCardSection
        asOf={asOf}
        detail={detail}
        id={id}
        list={list}
        setAsOf={setAsOf}
        setId={setId}
      />
      {detail.isError && (
        <ErrorText role="alert" className="text-destructive text-sm">
          {(detail.error as Error).message}
        </ErrorText>
      )}
      {detail.data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                {detail.data.contract.locationGroup}/{detail.data.contract.unitNumber} ·{" "}
                {detail.data.contract.tenantName} (
                {detail.data.perspective === "TENANT"
                  ? t("unified-rental.tenantPayable")
                  : t("unified-rental.landlordReceivable")}
                )
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {rentalTotalsTiles(detail.data).map(([label, v]) => (
                  <div key={label}>
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="font-semibold text-lg tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {tNode("unified-rental.contractCurrencyMonthlyRent", {
                  currency: detail.data.contract.currency,
                  monthlyRent: detail.data.contract.monthlyRent,
                  startDate: detail.data.contract.startDate,
                  endDate: detail.data.contract.endDate ?? t("unified-rental.ongoing"),
                  asOfDate: detail.data.asOfDate,
                })}
              </p>
              {detail.data.warnings.map((w, i) => (
                <ErrorText role="alert" key={i} className="text-sm text-destructive">
                  {w}
                </ErrorText>
              ))}
            </CardContent>
          </Card>
          <UnifiedRentalPeriodsCard
            periods={detail.data.periods}
            scope={`${detail.data.module}|${detail.data.contract.id}|${detail.data.asOfDate}`}
            voucherLink={voucherLink}
          />
          <Card>
            <PostedPaymentsHeader />
            <CardContent className="space-y-2">
              <Button variant="outline" size="sm" onClick={() => setShowPayments((x) => !x)}>
                {showPayments ? t("unified-rental.hidePaymentDetails") : t("unified-rental.viewPaymentsAndHistorical")}
              </Button>
              {showPayments && (
                <DataTable
                  maxHeight="var(--workspace-table-max-height)"
                  emptyMessage=""
                  rows={detail.data.payments}
                  rowKey={(p) => p.id}
                  columns={unifiedRentalPaymentColumns(voucherLink)}
                />
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("unified-rental.guaranteeSecurityDepositEviden")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {tNode("unified-rental.pledgedDepositInContract", {
                  value: " " + detail.data.guarantee.contractPledgeNative,
                  currency: detail.data.contract.currency,
                })}
              </p>
              <p className="text-sm">
                {tNode("unified-rental.depositStatementFlagBook", {
                  value: detail.data.guarantee.statementFlag ? t("unified-rental.yes") : t("unified-rental.no"),
                  ledgerEvidenceUsd: detail.data.guarantee.ledgerEvidenceUsd,
                })}
              </p>
              <div className="max-h-[230px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                {detail.data.guarantee.vouchers.map((g, i) => (
                  <div key={g.voucherId + ":" + i} className="border-b py-2 flex flex-wrap gap-x-3 text-sm">
                    <span>{g.date}</span>
                    <a className="underline" href={voucherLink(g.voucherId)}>
                      {g.voucherNumber}
                    </a>
                    <span>{g.accountCode}</span>
                    <span className="tabular-nums">{g.signedUsd} USD</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("unified-rental.maintenancePropertyExpenseAttr")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">{t("unified-rental.selectAnExistingPosted")}</p>
              <UnifiedRentalAccountingSection
                amount={amount}
                category={category}
                note={note}
                setAmount={setAmount}
                setCategory={setCategory}
                setNote={setNote}
                setRequestId={setRequestId}
                setVoucher={setVoucher}
                voucher={voucher}
              />
              <Button
                disabled={
                  !Number.isSafeInteger(Number(voucher)) ||
                  Number(voucher) < 1 ||
                  !amount.trim() ||
                  post.isPending ||
                  !!asOf
                }
                onClick={() => post.mutate()}
              >
                {t("unified-rental.attributeExistingExpense")}
              </Button>
              {asOf && <p className="text-xs text-muted-foreground">{t("unified-rental.historicalAsOfViews")}</p>}
              <div className="max-h-[360px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                {detail.data.expenses.map((e) => (
                  <UnifiedRentalExpenseRow key={e.id} e={e} voucherLink={voucherLink} voidLink={voidLink} asOf={asOf} />
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("unified-rental.accountingTreatmentAndLimitati")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              {Object.values(detail.data.limitations).map((v, i) => (
                <p key={i}>{v}</p>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
