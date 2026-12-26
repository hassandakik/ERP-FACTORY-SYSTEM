import { ErrorText } from "@/components/error-help/ErrorText";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalCloseReviewCatalog, fiscalCloseReviewText } from "@/i18n/catalog/fiscal-close-review";
import { type Readiness } from "@/pages/fiscal-close-review/FiscalCloseReviewTypes";

export default function FiscalCloseReview() {
  const { t, tNode } = useModuleTranslation(fiscalCloseReviewCatalog);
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
                  readiness: t("fiscal-close-review.closeReadiness"),
                  signoffs: t("fiscal-close-review.independentSignoffs"),
                  history: t("fiscal-close-review.reviewedClosures"),
                  audit: t("fiscal-close-review.auditEvents"),
                } as const
              )[k]
            }
          </Button>
        ))}
      </div>
      {!canQuery && <p className="text-sm text-muted-foreground">{t("fiscal-close-review.enterBothPeriodDates")}</p>}
      {readiness.isFetching && (
        <p className="text-sm text-muted-foreground">{t("fiscal-close-review.readingPostedVoucherAnd")}</p>
      )}
      {readiness.isError && (
        <ErrorText className="text-sm text-destructive" role="alert">
          {(readiness.error as Error).message}
        </ErrorText>
      )}
      {data && tab === "readiness" && (
        <Card>
          <CardHeader>
            <CardTitle>{t("fiscal-close-review.readOnlyFinancialClose")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm font-semibold">
              {data.blockers.length === 0
                ? t("fiscal-close-review.sourceReadinessChecksPassed")
                : fiscalCloseReviewText("fiscal-close-review.countBlockingIssueSReview", {
                    count: data.blockers.length,
                  })}
            </p>
            <PostedVouchersSection data={data} />
            <div className="grid sm:grid-cols-2 gap-2 text-sm">
              <div>
                {tNode("fiscal-close-review.voucherDateLock", { yes: yes(data.protections.voucherDateGuardInstalled) })}
              </div>
              <div>
                {tNode("fiscal-close-review.voucherLineDateLock", {
                  yes: yes(data.protections.entryDateGuardInstalled),
                })}
              </div>
              <div>
                {tNode("fiscal-close-review.all10TableBound", { yes: yes(data.protections.auditChainInstalled) })}
              </div>
              <div>
                {tNode("fiscal-close-review.all7MasterOpening", {
                  yes: yes(data.protections.openingBalanceGuardInstalled),
                })}
              </div>
              <div>
                {tNode("fiscal-close-review.fiscalReviewMetadataForce", {
                  yes: yes(data.protections.reviewMetadataCompanyRlsInstalled),
                })}
              </div>
            </div>
            {data.blockers.map((x, i) => (
              <p key={i} className="text-sm text-destructive">
                <strong>{t("fiscal-close-review.blocker")}</strong> {x}
              </p>
            ))}
            {data.warnings.map((x, i) => (
              <p key={i} className="text-sm text-muted-foreground">
                <strong>{t("fiscal-close-review.review")}</strong> {x}
              </p>
            ))}
            <div className="text-xs text-muted-foreground break-all">
              {tNode("fiscal-close-review.evidenceFingerprint", { evidenceHash: data.evidenceHash })}
            </div>
            <p className="text-sm font-medium">{t("fiscal-close-review.thisChecklistMeasuresPosted")}</p>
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
            <CardTitle>{t("fiscal-close-review.fiscalApprovalAndClose")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm text-muted-foreground">{t("fiscal-close-review.showsStoredApprovalClose")}</p>
            {audit.isError && (
              <ErrorText role="alert" className="text-sm text-destructive">
                {(audit.error as Error).message}
              </ErrorText>
            )}
            <div className="max-h-[540px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <MobileCardsTable className="w-full text-sm">
                <thead>
                  <tr className="border-b text-start">
                    <th className="p-2">{t("fiscal-close-review.timestamp")}</th>
                    <th className="p-2">{t("fiscal-close-review.action")}</th>
                    <th className="p-2">{t("fiscal-close-review.source")}</th>
                    <th className="p-2">{t("fiscal-close-review.actor")}</th>
                    <th className="p-2">{t("fiscal-close-review.reference")}</th>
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

function PostedVouchersSection({ data }: { data: Readiness }) {
  const { t } = useModuleTranslation(fiscalCloseReviewCatalog);
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {(
        [
          [t("fiscal-close-review.postedVouchers"), data.source.postedVouchers],
          [t("fiscal-close-review.postedSourceLines"), data.source.postedVoucherLines],
          [t("fiscal-close-review.trialBalanceDifferenceUsd"), data.trialBalance.differenceUsd],
          [t("fiscal-close-review.openingImbalanceUsd"), data.trialBalance.openingDifferenceUsd],
          [t("fiscal-close-review.sourceVoucherImbalance"), data.source.balancedVoucherErrors],
          [t("fiscal-close-review.missingCrossCompanyAccount"), data.source.missingLedgerTargets],
          [t("fiscal-close-review.untranslatedFxLines"), data.source.nonUsdUntranslatedLines],
          [t("fiscal-close-review.pLHistoricalBase"), data.source.pnlBaseAmountMismatchLines],
          [t("fiscal-close-review.creatorIdentityUnavailable"), data.source.postingsWithoutActor],
        ] as Array<[string, string | number]>
      ).map(([k, v]) => (
        <div key={k}>
          <p className="text-xs text-muted-foreground">{k}</p>
          <p className="font-semibold tabular-nums">{v}</p>
        </div>
      ))}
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
      title={fiscalCloseReviewText("fiscal-close-review.fiscalPeriodClosingAudit")}
      meta={selectedCompany?.name ?? fiscalCloseReviewText("fiscal-close-review.currentCompany")}
      subtitle={fiscalCloseReviewText("fiscal-close-review.readinessDualApprovalFinancial")}
    >
      {tab === "history" && history.data && (
        <RowsExportMenu
          title={fiscalCloseReviewText("fiscal-close-review.reviewedFiscalCloses")}
          rows={history.data.reviewedClosures}
          columns={[
            { header: fiscalCloseReviewText("fiscal-close-review.recorded"), value: (item) => item.certified_at },
            {
              header: fiscalCloseReviewText("fiscal-close-review.closure"),
              value: (item) => `Closure #${item.fiscal_closure_id ?? "reopened"}`,
            },
            {
              header: fiscalCloseReviewText("fiscal-close-review.voucher"),
              value: (item) => `Voucher #${item.closing_voucher_id}`,
            },
            {
              header: fiscalCloseReviewText("fiscal-close-review.accountingReviewer"),
              value: (item) => item.accounting_reviewer,
            },
            {
              header: fiscalCloseReviewText("fiscal-close-review.ownerReviewer"),
              value: (item) => item.owner_reviewer,
            },
            {
              header: fiscalCloseReviewText("fiscal-close-review.status"),
              value: (item) =>
                item.currently_closed
                  ? fiscalCloseReviewText("fiscal-close-review.closed")
                  : fiscalCloseReviewText("fiscal-close-review.reopenedNoLongerActive"),
            },
          ]}
          resource="erp.accounts"
          data-testid="button-export-fiscal-review"
        />
      )}
      {tab === "audit" && audit.data && (
        <RowsExportMenu
          title={fiscalCloseReviewText("fiscal-close-review.fiscalCloseAuditTrail")}
          rows={audit.data.events}
          columns={[
            { header: fiscalCloseReviewText("fiscal-close-review.timestamp"), value: (e) => e.recorded_at },
            { header: fiscalCloseReviewText("fiscal-close-review.action"), value: (e) => e.action },
            { header: fiscalCloseReviewText("fiscal-close-review.source"), value: (e) => e.table_name },
            { header: fiscalCloseReviewText("fiscal-close-review.actor"), value: (e) => e.username },
            { header: fiscalCloseReviewText("fiscal-close-review.reference"), value: (e) => e.record_identifier },
          ]}
          resource="erp.accounts"
          data-testid="button-export-fiscal-review"
        />
      )}
    </PageHeader>
  );
}
