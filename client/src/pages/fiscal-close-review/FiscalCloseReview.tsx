import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { FiscalCloseReviewCardSection, useFiscalCloseReviewState } from "./useFiscalCloseReviewState";
import {
  FiscalCloseReviewEnforcementCard,
  FiscalCloseReviewRecordedClosesCard,
} from "./FiscalCloseReviewEnforcementCard";
import { FiscalCloseReviewAuthorizationCard } from "./FiscalCloseReviewAuthorizationCard";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export default function FiscalCloseReview() {
  const {
    accounts,
    archiveReason,
    audit,
    canQuery,
    changePolicy,
    closeMutation,
    closeNote,
    confirmText,
    data,
    end,
    hasCurrent,
    history,
    note,
    policy,
    policyConfirm,
    policyReason,
    readiness,
    retainedId,
    reviewKind,
    revoke,
    selectedCompany,
    setArchiveReason,
    setCloseNote,
    setConfirmText,
    setEnd,
    setNote,
    setPolicyConfirm,
    setPolicyReason,
    setRetainedId,
    setReviewKind,
    setStart,
    setTab,
    signoff,
    start,
    tab,
    yes,
  } = useFiscalCloseReviewState();
  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="fiscal-close-review">
      {renderFiscalCloseHeading({ selectedCompany, tab, history, audit })}
      <FiscalCloseReviewEnforcementCard
        changePolicy={changePolicy}
        policy={policy}
        policyConfirm={policyConfirm}
        policyReason={policyReason}
        setPolicyConfirm={setPolicyConfirm}
        setPolicyReason={setPolicyReason}
      />
      <FiscalCloseReviewCardSection
        accounts={accounts}
        canQuery={canQuery}
        data={data}
        end={end}
        readiness={readiness}
        retainedId={retainedId}
        setConfirmText={setConfirmText}
        setEnd={setEnd}
        setRetainedId={setRetainedId}
        setStart={setStart}
        start={start}
      />
      <div className="flex gap-2 flex-wrap">
        {(["readiness", "signoffs", "history", "audit"] as const).map((k) => (
          <Button key={k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>
            {
              (
                {
                  readiness: "Close readiness",
                  signoffs: "Independent signoffs",
                  history: "Reviewed closures",
                  audit: "Audit events",
                } as const
              )[k]
            }
          </Button>
        ))}
      </div>
      {!canQuery && (
        <p className="text-sm text-muted-foreground">
          Enter both period dates and an existing Retained Earnings account ID to preview readiness.
        </p>
      )}
      {readiness.isFetching && (
        <p className="text-sm text-muted-foreground">Reading posted voucher and account evidence…</p>
      )}
      {readiness.isError && (
        <p className="text-sm text-destructive" role="alert">
          {(readiness.error as Error).message}
          <ErrorHelpButton />
        </p>
      )}
      {data && tab === "readiness" && (
        <Card>
          <CardHeader>
            <CardTitle>Read-only financial close checklist</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm font-semibold">
              {data.blockers.length === 0
                ? "Source-readiness checks passed — independent signoffs still required"
                : data.blockers.length + " blocking issue(s); review cannot be approved yet"}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  ["Posted vouchers", data.source.postedVouchers],
                  ["Posted source lines", data.source.postedVoucherLines],
                  ["Trial balance difference (USD)", data.trialBalance.differenceUsd],
                  ["Opening imbalance (USD)", data.trialBalance.openingDifferenceUsd],
                  ["Source voucher imbalance", data.source.balancedVoucherErrors],
                  ["Missing cross-company account target", data.source.missingLedgerTargets],
                  ["Untranslated FX lines", data.source.nonUsdUntranslatedLines],
                  ["P&L historical-base mismatch", data.source.pnlBaseAmountMismatchLines],
                  ["Creator identity unavailable", data.source.postingsWithoutActor],
                ] as Array<[string, string | number]>
              ).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs text-muted-foreground">{k}</p>
                  <p className="font-semibold tabular-nums">{v}</p>
                </div>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-2 text-sm">
              <div>Voucher-date lock: {yes(data.protections.voucherDateGuardInstalled)}</div>
              <div>Voucher-line date lock: {yes(data.protections.entryDateGuardInstalled)}</div>
              <div>All 10 table-bound audit triggers: {yes(data.protections.auditChainInstalled)}</div>
              <div>All 7 master opening-balance locks: {yes(data.protections.openingBalanceGuardInstalled)}</div>
              <div>Fiscal review metadata FORCE RLS: {yes(data.protections.reviewMetadataCompanyRlsInstalled)}</div>
            </div>
            {data.blockers.map((x, i) => (
              <p key={i} className="text-sm text-destructive">
                <strong>Blocker:</strong> {x}
              </p>
            ))}
            {data.warnings.map((x, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                <strong>Review:</strong> {x}
              </p>
            ))}
            <div className="text-xs text-muted-foreground break-all">Evidence fingerprint: {data.evidenceHash}</div>
            <p className="text-sm font-medium">
              This checklist measures posted-source readiness; it does not certify the historical economic completeness
              of Factory costs, intercompany elimination, rental balances or foreign exchange.
            </p>
          </CardContent>
        </Card>
      )}
      {data && tab === "signoffs" && (
        <FiscalCloseReviewAuthorizationCard
          reviewKind={reviewKind}
          setReviewKind={setReviewKind}
          note={note}
          setNote={setNote}
          data={data}
          signoff={signoff}
          hasCurrent={hasCurrent}
          archiveReason={archiveReason}
          setArchiveReason={setArchiveReason}
          revoke={revoke}
          closeNote={closeNote}
          setCloseNote={setCloseNote}
          confirmText={confirmText}
          setConfirmText={setConfirmText}
          closeMutation={closeMutation}
        />
      )}
      {tab === "history" && <FiscalCloseReviewRecordedClosesCard history={history} />}
      {tab === "audit" && (
        <Card>
          <CardHeader>
            <CardTitle>Fiscal approval and close audit trail</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Shows stored approval/close/reopen audit events for this company only (latest 250).
            </p>
            {audit.isError && (
              <p role="alert" className="text-sm text-destructive">
                {(audit.error as Error).message}
                <ErrorHelpButton />
              </p>
            )}
            <div className="max-h-[540px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <MobileCardsTable className="w-full text-sm">
                <thead>
                  <tr className="border-b text-start">
                    <th className="p-2">Timestamp</th>
                    <th className="p-2">Action</th>
                    <th className="p-2">Source</th>
                    <th className="p-2">Actor</th>
                    <th className="p-2">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.data?.events.map((e) => (
                    <tr key={e.id} className="border-b">
                      <td className="p-2">{e.recorded_at}</td>
                      <td className="p-2">{e.action}</td>
                      <td className="p-2">{e.table_name}</td>
                      <td className="p-2">{e.username}</td>
                      <td className="p-2">{e.record_identifier ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function renderFiscalCloseHeading({
  selectedCompany,
  tab,
  history,
  audit,
}: Pick<ReturnType<typeof useFiscalCloseReviewState>, "selectedCompany" | "tab" | "history" | "audit">) {
  return (
    <PageHeader
      title="Fiscal Period Closing & Audit Review"
      meta={selectedCompany?.name ?? "Current company"}
      subtitle="Readiness, dual approval, financial audit controls and reviewed close. This screen does not edit old vouchers."
    >
      {tab === "history" && history.data && (
        <RowsExportMenu
          title="Reviewed Fiscal Closes"
          rows={history.data.reviewedClosures}
          columns={[
            { header: "Recorded", value: (item) => item.certified_at },
            { header: "Closure", value: (item) => `Closure #${item.fiscal_closure_id ?? "reopened"}` },
            { header: "Voucher", value: (item) => `Voucher #${item.closing_voucher_id}` },
            { header: "Accounting reviewer", value: (item) => item.accounting_reviewer },
            { header: "Owner reviewer", value: (item) => item.owner_reviewer },
            { header: "Status", value: (item) => (item.currently_closed ? "Closed" : "Reopened / no longer active") },
          ]}
          resource="erp.accounts"
          data-testid="button-export-fiscal-review"
        />
      )}
      {tab === "audit" && audit.data && (
        <RowsExportMenu
          title="Fiscal Close Audit Trail"
          rows={audit.data.events}
          columns={[
            { header: "Timestamp", value: (e) => e.recorded_at },
            { header: "Action", value: (e) => e.action },
            { header: "Source", value: (e) => e.table_name },
            { header: "Actor", value: (e) => e.username },
            { header: "Reference", value: (e) => e.record_identifier },
          ]}
          resource="erp.accounts"
          data-testid="button-export-fiscal-review"
        />
      )}
    </PageHeader>
  );
}
