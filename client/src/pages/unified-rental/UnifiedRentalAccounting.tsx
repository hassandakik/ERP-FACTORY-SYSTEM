import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UnifiedRentalAccountingCardSection, UnifiedRentalAccountingSection } from "./useUnifiedRentalAccountingState";
import { UnifiedRentalAccountingHeader } from "./UnifiedRentalAccountingHeader";
import { useUnifiedRentalAccountingData } from "./useUnifiedRentalAccountingData";
import { unifiedRentalPaymentColumns } from "./UnifiedRentalPaymentRow";
import { DataTable } from "@/components/ui/data-table";
import { UnifiedRentalExpenseRow } from "./UnifiedRentalExpenseRow";

export default function UnifiedRentalAccounting() {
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
    setVoidReason,
    setVoucher,
    showPayments,
    voidLink,
    voidReason,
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
        <p role="alert" className="text-destructive text-sm">
          {(detail.error as Error).message}
        </p>
      )}
      {detail.data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>
                {detail.data.contract.locationGroup}/{detail.data.contract.unitNumber} ·{" "}
                {detail.data.contract.tenantName} (
                {detail.data.perspective === "TENANT" ? "Tenant payable" : "Landlord receivable"})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {(
                  [
                    ["Due rent (native)", detail.data.totals.expectedDue],
                    ["Posted rent applied (native)", detail.data.totals.postedAgainstDue],
                    [
                      detail.data.perspective === "LANDLORD" ? "Rent receivable" : "Rent payable",
                      detail.data.totals.outstanding,
                    ],
                    ["Advance / overpaid rent (native)", detail.data.totals.advanceFuturePeriods],
                    ["Scheduled, not posted (native)", detail.data.totals.scheduledNotPosted],
                    ["Property expenses allocated (USD)", detail.data.totals.maintenanceExpensesBaseUsd],
                    ["Contract deposit pledge (native)", detail.data.totals.depositPledgeNative],
                    ["Deposit book evidence (USD)", detail.data.totals.depositBalanceEvidenceUsd],
                  ] as Array<[string, string]>
                ).map(([label, v]) => (
                  <div key={label}>
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="font-semibold text-lg tabular-nums">{v}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Contract currency: {detail.data.contract.currency} · Monthly rent: {detail.data.contract.monthlyRent} ·
                Contract: {detail.data.contract.startDate} to {detail.data.contract.endDate ?? "ongoing"} · As-of:{" "}
                {detail.data.asOfDate}
              </p>
              {detail.data.warnings.map((w, i) => (
                <p role="alert" key={i} className="text-sm text-destructive">
                  {w}
                </p>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Monthly rent / accrual / arrears</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <DataTable
                maxHeight="490px"
                emptyMessage="No contractual month is due yet."
                rows={detail.data.periods}
                rowKey={(p) => p.year + "-" + p.month}
                rowProps={() => ({ className: "align-top" })}
                columns={[
                  { id: "due", header: "Due", phone: "title", cell: (p) => p.dueDate },
                  { id: "expected", header: "Expected", numeric: true, cell: (p) => p.expected },
                  { id: "paid", header: "Paid", numeric: true, cell: (p) => p.paid },
                  { id: "outstanding", header: "Outstanding", numeric: true, cell: (p) => p.outstanding },
                  {
                    id: "accrual",
                    header: "Accrual evidence",
                    cell: (p) => (
                      <>
                        {p.accrualVoucherId ? (
                          <a className="underline" href={voucherLink(p.accrualVoucherId)}>
                            Voucher #{p.accrualVoucherId}
                          </a>
                        ) : p.accrualStale ? (
                          "Stale accrual link"
                        ) : (
                          "Not accrued"
                        )}
                        {(p.usedPrepaidAccount || p.usedAdvanceAccount) && (
                          <div className="text-xs text-muted-foreground">Advance/prepaid recognition</div>
                        )}
                      </>
                    ),
                  },
                  {
                    id: "status",
                    header: "Status",
                    cell: (p) => (
                      <>
                        {p.status}
                        {p.cacheDifference !== null && p.cacheDifference !== "0.00" && (
                          <div className="text-xs text-destructive">Cached paid differs by {p.cacheDifference}</div>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Posted / scheduled payment allocations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" size="sm" onClick={() => setShowPayments((x) => !x)}>
                {showPayments ? "Hide payment details" : "View payments and historical rates"}
              </Button>
              {showPayments && (
                <DataTable
                  maxHeight="430px"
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
              <CardTitle>Guarantee / security deposit evidence</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Pledged deposit in contract currency:
                {" " + detail.data.guarantee.contractPledgeNative} {detail.data.contract.currency}. Posted deposit
                asset/liability movements are shown in booked USD, without converting the original pledge at today's
                rate.
              </p>
              <p className="text-sm">
                Deposit statement flag: {detail.data.guarantee.statementFlag ? "yes" : "no"} · Book evidence:{" "}
                {detail.data.guarantee.ledgerEvidenceUsd} USD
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
              <CardTitle>Maintenance / property expense attribution</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Select an existing posted expense voucher and attribute only its expense debit to this rental contract.
                Several units may share one voucher, but total allocations cannot exceed its booked USD expense. This
                creates no new expense, bill, cash movement, or voucher.
              </p>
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
                Attribute existing expense
              </Button>
              {asOf && (
                <p className="text-xs text-muted-foreground">
                  Historical as-of views are read-only. Clear the as-of date to attribute expenses.
                </p>
              )}
              <div className="max-h-[360px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                {detail.data.expenses.map((e) => (
                  <UnifiedRentalExpenseRow
                    key={e.id}
                    e={e}
                    voucherLink={voucherLink}
                    voidReason={voidReason}
                    voidLink={voidLink}
                    asOf={asOf}
                  />
                ))}
              </div>
              <div>
                <Label>Required reason for removing a linked allocation</Label>
                <Input
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Explain the correction"
                />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Accounting treatment and limitations</CardTitle>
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
