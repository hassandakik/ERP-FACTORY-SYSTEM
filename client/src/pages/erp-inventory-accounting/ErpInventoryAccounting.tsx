import { ErrorText } from "@/components/error-help/ErrorText";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
/**
 * Phase 6 ERP inventory and COGS ledger bridge.
 * Read-only: a discrepancy is not a mandate to generate correction vouchers.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { type Audit, sourceLabel, type Kind, type Status } from "./ErpInventoryAccountingHelpers";
import { useErpInventoryAccountingState } from "./useErpInventoryAccountingState";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { erpInventoryAccountingCatalog, ErpInventoryAccountingMessage } from "@/i18n/catalog/erp-inventory-accounting";

import { type Dispatch, type SetStateAction } from "react";

export default function ErpInventoryAccounting() {
  const { t } = useModuleTranslation(erpInventoryAccountingCatalog);
  const { asOf, setAsOf, kind, setKind, status, setStatus, audit, readiness, current, rows } =
    useErpInventoryAccountingState();
  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="erp-inventory-accounting">
      <PageHeader
        title={t("erp-inventory-accounting.erpInventoryCogsAccounting")}
        subtitle={t("erp-inventory-accounting.tracePurchasesOffloadsSales")}
      >
        {current && (
          <RowsExportMenu
            title={t("erp-inventory-accounting.erpInventoryAccounting")}
            period={{ to: asOf }}
            filters={[
              {
                label: t("erp-inventory-accounting.source"),
                value: kind === "all" ? t("erp-inventory-accounting.all") : sourceLabel(kind),
              },
              {
                label: t("erp-inventory-accounting.status"),
                value: status === "all" ? t("erp-inventory-accounting.all") : status.replaceAll("_", " "),
              },
            ]}
            rows={rows}
            columns={[
              { header: t("erp-inventory-accounting.source"), value: (row) => sourceLabel(row.kind) },
              { header: t("erp-inventory-accounting.document"), value: (row) => row.documentNumber },
              { header: t("erp-inventory-accounting.date"), value: (row) => row.documentDate },
              { header: t("erp-inventory-accounting.linkedJournal"), value: (row) => row.linkedJournalNumber },
              {
                header: t("erp-inventory-accounting.recordedCostDelta"),
                value: (row) => row.expectedStockMovement ?? t("erp-inventory-accounting.notReconstructable"),
              },
              {
                header: t("erp-inventory-accounting.postedStockDelta"),
                value: (row) => row.postedStockMovement,
                type: "number",
              },
              { header: t("erp-inventory-accounting.auditStatus"), value: (row) => row.status.replaceAll("_", " ") },
              { header: t("erp-inventory-accounting.note"), value: (row) => row.note },
            ]}
            resource="erp.accounts"
            data-testid="button-export-erp-inventory-accounting"
          />
        )}
      </PageHeader>
      {renderPolicyAndCutover({ current, readiness })}
      <Card>
        <CardHeader>
          <CardTitle>{t("erp-inventory-accounting.inventoryAtCostVs")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="inventory-accounting-date">{t("erp-inventory-accounting.asOfDate")}</Label>
              <BrowseDateNavigation value={asOf} onChange={setAsOf} scopeKey="inventory-as-of">
                <Input
                  id="inventory-accounting-date"
                  type="date"
                  value={asOf}
                  onChange={(e) => setAsOf(e.target.value)}
                />
              </BrowseDateNavigation>
            </div>
            <Button
              variant="outline"
              disabled={audit.isFetching}
              onClick={() => {
                void audit.refetch();
                void readiness.refetch();
              }}
            >
              {t("erp-inventory-accounting.refreshAudit")}
            </Button>
          </div>
          {audit.isError && (
            <ErrorText className="text-sm text-destructive" role="alert">
              {(audit.error as Error).message}
            </ErrorText>
          )}
          {current && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(
                  [
                    [t("erp-inventory-accounting.erpStockAtRecorded"), current.valuation.subLedgerAtCost],
                    [t("erp-inventory-accounting.inventoryLedgerPerpetualOnly"), current.valuation.ledgerInventory],
                    [t("erp-inventory-accounting.glInventoryDifference"), current.valuation.difference],
                  ] as Array<[string, string | null]>
                ).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="font-semibold tabular-nums">{value ?? t("erp-inventory-accounting.notApplicable")}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{current.valuation.basis}</p>
              {!current.valuation.historicalReliable && (
                <p className="text-xs text-muted-foreground">
                  {t("erp-inventory-accounting.historicalStockValuesRely")}
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>
      {current && (
        <Card>
          <CardHeader>
            <CardTitle>{t("erp-inventory-accounting.sourceLinkedAccountingJournals")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {Object.entries(current.summary)
                .filter(([key]) => key !== "truncated")
                .map(([key, value]) => (
                  <div key={key}>
                    <p className="text-xs text-muted-foreground">{key}</p>
                    <p className="text-lg font-semibold tabular-nums">{String(value)}</p>
                  </div>
                ))}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <DocumentKindFilter kind={kind} setKind={setKind} />
              <div>
                <Label>{t("erp-inventory-accounting.status")}</Label>
                <Select value={status} onValueChange={(value) => setStatus(value as Status | "all")}>
                  <SelectTrigger className="h-9 w-auto text-sm" aria-label={t("erp-inventory-accounting.status")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("erp-inventory-accounting.allStatuses")}</SelectItem>
                    {(
                      ["posted", "review", "missing", "cost_mismatch", "date_mismatch", "expected_periodic"] as Status[]
                    ).map((k) => (
                      <SelectItem key={k} value={k}>
                        {k.replaceAll("_", " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {current.summary.truncated && (
              <p className="text-sm text-warning-soft-foreground">{t("erp-inventory-accounting.theSourceAuditIs")}</p>
            )}
            <div className="max-h-[650px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
              <MobileCardsTable className="w-full text-sm">
                <thead>
                  <tr className="border-b text-start">
                    <th className="p-2">{t("erp-inventory-accounting.source")}</th>
                    <th className="p-2">{t("erp-inventory-accounting.date")}</th>
                    <th className="p-2">{t("erp-inventory-accounting.linkedJournal")}</th>
                    <th className="p-2 text-end">{t("erp-inventory-accounting.recordedCostDelta")}</th>
                    <th className="p-2 text-end">{t("erp-inventory-accounting.postedStockDelta")}</th>
                    <th className="p-2">{t("erp-inventory-accounting.auditStatus")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={row.kind + row.sourceId + "-" + i} className="border-b align-top">
                      <td className="p-2">
                        {sourceLabel(row.kind)}
                        <div className="text-xs text-muted-foreground">{row.documentNumber}</div>
                      </td>
                      <td className="p-2">{row.documentDate}</td>
                      <td className="p-2">
                        {row.linkedJournalId !== null ? (
                          <a className="underline" href={`/voucher-detail/${row.linkedJournalId}`}>
                            {row.linkedJournalNumber}
                          </a>
                        ) : (
                          row.linkedJournalNumber
                        )}
                      </td>
                      <td className="p-2 text-end tabular-nums">
                        {row.expectedStockMovement ?? t("erp-inventory-accounting.notReconstructable")}
                      </td>
                      <td className="p-2 text-end tabular-nums">{row.postedStockMovement ?? "—"}</td>
                      <td className="p-2">
                        {row.status.replaceAll("_", " ")}
                        <p className="text-xs text-muted-foreground">{row.note}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
              {rows.length === 0 && (
                <p className="p-3 text-sm text-muted-foreground">
                  {t("erp-inventory-accounting.noSourceDocumentsMatch")}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t("erp-inventory-accounting.noActionsOnThis")}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DocumentKindFilter({ kind, setKind }: { kind: string; setKind: Dispatch<SetStateAction<Kind | "all">> }) {
  const { t } = useModuleTranslation(erpInventoryAccountingCatalog);
  return (
    <div>
      <Label>{t("erp-inventory-accounting.documentKind")}</Label>
      <Select value={kind} onValueChange={(value) => setKind(value as Kind | "all")}>
        <SelectTrigger className="h-9 w-auto text-sm" aria-label={t("erp-inventory-accounting.documentKind")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("erp-inventory-accounting.allKinds")}</SelectItem>
          {(["sale", "purchase_order", "offload", "inventory_movement", "credit_debit_note", "transfer"] as Kind[]).map(
            (k) => (
              <SelectItem key={k} value={k}>
                {sourceLabel(k)}
              </SelectItem>
            )
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

function renderPolicyAndCutover({
  current,
  readiness,
}: Pick<ReturnType<typeof useErpInventoryAccountingState>, "current" | "readiness">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <ErpInventoryAccountingMessage k="erp-inventory-accounting.accountingPolicyCutover" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {current && <AuditFacts current={current} />}
        {!current?.postingReady && (
          <p className="text-sm text-warning-soft-foreground">
            <ErpInventoryAccountingMessage k="erp-inventory-accounting.theExistingPerpetualInventory" />
          </p>
        )}
        <p>
          <ErpInventoryAccountingMessage k="erp-inventory-accounting.inventoryIsValuedAt" />
        </p>
        {readiness.isError && <ErrorText className="text-destructive">{(readiness.error as Error).message}</ErrorText>}
        {readiness.data && (
          <>
            <p>
              <strong>
                <ErpInventoryAccountingMessage k="erp-inventory-accounting.existingCutoverReadiness" />
              </strong>{" "}
              <ErpInventoryAccountingMessage
                k="erp-inventory-accounting.targetDate"
                params={{
                  value: readiness.data.ready ? (
                    <ErpInventoryAccountingMessage k="erp-inventory-accounting.readyForFurtherCertification" />
                  ) : (
                    <ErpInventoryAccountingMessage k="erp-inventory-accounting.notReady" />
                  ),
                  effectiveFrom: readiness.data.effectiveFrom,
                }}
              />
            </p>
            {(readiness.data.blockers ?? []).length > 0 && (
              <div className="space-y-1">
                {readiness.data.blockers.map((b) => (
                  <p key={b.code} className="text-sm">
                    <span className="font-semibold">{b.code}</span> ({b.count}): {b.message}
                  </p>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              <ErpInventoryAccountingMessage k="erp-inventory-accounting.readinessIsDiagnosticOnly" />
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function AuditFacts({ current }: { current: Audit }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <div>
        <p className="text-muted-foreground">
          <ErpInventoryAccountingMessage k="erp-inventory-accounting.bookkeepingMode" />
        </p>
        <p className="font-semibold">{current.accountingMode}</p>
      </div>
      <div>
        <p className="text-muted-foreground">
          <ErpInventoryAccountingMessage k="erp-inventory-accounting.cutoverEffectiveFrom" />
        </p>
        <p className="font-semibold">
          {current.cutover?.effectiveFrom ?? <ErpInventoryAccountingMessage k="erp-inventory-accounting.notApplied" />}
        </p>
      </div>
      <div>
        <p className="text-muted-foreground">
          <ErpInventoryAccountingMessage k="erp-inventory-accounting.postingGate" />
        </p>
        <p className="font-semibold">
          {current.postingReady ? (
            <ErpInventoryAccountingMessage k="erp-inventory-accounting.available" />
          ) : (
            <ErpInventoryAccountingMessage k="erp-inventory-accounting.disabledNoActivation" />
          )}
        </p>
      </div>
    </div>
  );
}
