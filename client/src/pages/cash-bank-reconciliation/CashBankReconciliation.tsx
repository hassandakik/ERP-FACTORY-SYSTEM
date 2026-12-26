import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type Detail, exact } from "./CashBankReconciliationTypes";
import { CashBankReconciliationSection, useCashBankReconciliationState } from "./useCashBankReconciliationState";
import { CashBankReconciliationHeader } from "./CashBankReconciliationHeader";
import { CashBankReconciliationAccountCard } from "./CashBankReconciliationAccountCard";
import { CashBankReconciliationImportCard } from "./CashBankReconciliationImportCard";
import { CashBankReconciliationStatementsCard } from "./CashBankReconciliationStatementsCard";
import { bookEntryStatus } from "./CashBankBookEntryStatusCell";
import { DataTable } from "@/components/ui/data-table";
import { CashBankReconciliationBalanceGrid } from "./CashBankReconciliationBalanceGrid";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";

import { type DefinedQueryObserverResult, type QueryObserverPlaceholderResult } from "@tanstack/react-query";

export default function CashBankReconciliation() {
  const { t, tNode } = useModuleTranslation(cashBankReconciliationCatalog);
  const {
    account,
    accounts,
    bookEntriesShown,
    busy,
    createPath,
    current,
    detail,
    file,
    form,
    importMutation,
    matchMutation,
    matchesValid,
    preview,
    previewMutation,
    reason,
    reviewCategory,
    reviewMutation,
    reviewNote,
    selected,
    selectedEntry,
    selectedLine,
    setAccount,
    setFile,
    setForm,
    setPreview,
    setReason,
    setReviewCategory,
    setReviewNote,
    setSelectedEntry,
    setSelectedLine,
    setStatementId,
    statementId,
    statements,
    confirmUnmatch,
    unmatchMutation,
    voucherPath,
  } = useCashBankReconciliationState();

  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="cash-bank-reconciliation">
      <CashBankReconciliationHeader createPath={createPath} detail={detail} bookEntriesShown={bookEntriesShown} />
      <CashBankReconciliationAccountCard
        accounts={accounts}
        account={account}
        setAccount={setAccount}
        setStatementId={setStatementId}
        setSelectedLine={setSelectedLine}
        setPreview={setPreview}
      />
      {current && (
        <CashBankReconciliationImportCard
          busy={busy}
          file={file}
          form={form}
          importMutation={importMutation}
          preview={preview}
          previewMutation={previewMutation}
          setFile={setFile}
          setForm={setForm}
          setPreview={setPreview}
        />
      )}
      {current && (
        <CashBankReconciliationStatementsCard
          statements={statements}
          statementId={statementId}
          setStatementId={setStatementId}
          setSelectedLine={setSelectedLine}
          setSelectedEntry={setSelectedEntry}
        />
      )}
      {detail.isError && (
        <ErrorText className="text-sm text-destructive" role="alert">
          {(detail.error as Error).message}
        </ErrorText>
      )}
      {detail.data && (
        <>
          <AllListedStatementCard detail={detail} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t("cash-bank-reconciliation.n5StatementMovements")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <DataTable
                  className="text-xs"
                  maxHeight="var(--workspace-table-max-height)"
                  emptyMessage=""
                  rows={detail.data.lines}
                  rowKey={(line) => line.id}
                  columns={[
                    {
                      id: "date",
                      header: t("cash-bank-reconciliation.dateReference"),
                      phone: "title",
                      cell: (line) => (
                        <>
                          {line.date}
                          <div className="text-muted-foreground">{line.reference || line.description}</div>
                        </>
                      ),
                    },
                    {
                      id: "amount",
                      header: t("cash-bank-reconciliation.amount"),
                      numeric: true,
                      cell: (line) => line.amount,
                    },
                    {
                      id: "status",
                      header: t("cash-bank-reconciliation.status"),
                      cell: (line) => (
                        <>
                          {line.status}
                          {line.reviewCategory && (
                            <div className="text-muted-foreground">{line.reviewCategory.replaceAll("_", " ")}</div>
                          )}
                          {line.matchedVoucherId && (
                            <div>
                              <a className="underline" href={voucherPath(line.matchedVoucherId)}>
                                {line.matchedVoucherNumber}
                              </a>
                            </div>
                          )}
                        </>
                      ),
                    },
                    {
                      id: "action",
                      header: t("cash-bank-reconciliation.action"),
                      phone: "actions",
                      cell: (line) =>
                        line.matchId !== null ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={unmatchMutation.isPending}
                            onClick={() => confirmUnmatch(line)}
                          >
                            {t("cash-bank-reconciliation.unmatch")}
                          </Button>
                        ) : (
                          <Button
                            variant={selectedLine === line.id ? "default" : "outline"}
                            size="sm"
                            onClick={() => {
                              setSelectedLine(line.id);
                              setSelectedEntry(null);
                              setReviewCategory(line.reviewCategory ?? "");
                              setReviewNote(line.reviewNote ?? "");
                            }}
                          >
                            {t("cash-bank-reconciliation.select")}
                          </Button>
                        ),
                    },
                  ]}
                />
                <CashBankReconciliationSection
                  reviewCategory={reviewCategory}
                  reviewMutation={reviewMutation}
                  reviewNote={reviewNote}
                  selectedLine={selectedLine}
                  setReviewCategory={setReviewCategory}
                  setReviewNote={setReviewNote}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("cash-bank-reconciliation.n6PostedVoucher")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {selected && (
                  <p className="text-sm">
                    {tNode("cash-bank-reconciliation.selectedStatement", {
                      id: selected.id,
                      amount: selected.amount,
                      currency: detail.data.statement.currency,
                    })}
                  </p>
                )}
                <DataTable
                  className="text-xs"
                  maxHeight="var(--workspace-table-max-height)"
                  emptyMessage=""
                  rows={bookEntriesShown}
                  rowKey={(item) => item.entryId}
                  columns={[
                    {
                      id: "voucher",
                      header: t("cash-bank-reconciliation.voucherDate"),
                      phone: "title",
                      cell: (item) => (
                        <>
                          <a className="underline" href={voucherPath(item.voucherId)}>
                            {item.voucherNumber}
                          </a>
                          <div className="text-muted-foreground">
                            {tNode("cash-bank-reconciliation.entry", { date: item.date, entryId: item.entryId })}
                          </div>
                        </>
                      ),
                    },
                    {
                      id: "amount",
                      header: t("cash-bank-reconciliation.amount"),
                      numeric: true,
                      cell: (item) => (
                        <>
                          {item.amount} {item.currency}
                        </>
                      ),
                    },
                    {
                      id: "status",
                      header: t("cash-bank-reconciliation.status"),
                      cell: (item) => bookEntryStatus(item),
                    },
                    {
                      id: "action",
                      header: t("cash-bank-reconciliation.action"),
                      phone: "actions",
                      cell: (item) => (
                        <Button
                          size="sm"
                          variant={selectedEntry === item.entryId ? "default" : "outline"}
                          disabled={
                            !item.eligible ||
                            !selected ||
                            !exact(item.amount, selected.amount) ||
                            item.currency !== detail.data.statement.currency
                          }
                          onClick={() => setSelectedEntry(item.entryId)}
                        >
                          {t("cash-bank-reconciliation.select")}
                        </Button>
                      ),
                    },
                  ]}
                />
                <Label htmlFor="match-note">{t("cash-bank-reconciliation.matchingNoteOptional")}</Label>
                <Input id="match-note" value={reason} onChange={(e) => setReason(e.target.value)} />
                <Button
                  className="w-full"
                  disabled={!matchesValid || matchMutation.isPending}
                  onClick={() => matchMutation.mutate()}
                >
                  {matchMutation.isPending
                    ? t("cash-bank-reconciliation.matching")
                    : t("cash-bank-reconciliation.matchSelected")}
                </Button>
                <p className="text-xs text-muted-foreground">{t("cash-bank-reconciliation.bankFeesTransfers")}</p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function AllListedStatementCard({
  detail,
}: {
  detail: DefinedQueryObserverResult<Detail, Error> | QueryObserverPlaceholderResult<Detail, Error>;
}) {
  const { tNode, t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {tNode("cash-bank-reconciliation.n4StatementVsBook", { currency: detail.data.statement.currency })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <CashBankReconciliationBalanceGrid balances={detail.data.balances} />
        <p className="text-sm">
          {detail.data.balances.reconcilable
            ? t("cash-bank-reconciliation.allListedStatement")
            : t("cash-bank-reconciliation.outstandingUnmatched")}
        </p>
        {(!detail.data.balances.openingVerified ||
          detail.data.balances.unverifiedEntries > 0 ||
          detail.data.balances.otherCurrencyEntries > 0) && <LedgerClosingBalanceNote data={detail.data} />}
      </CardContent>
    </Card>
  );
}

function LedgerClosingBalanceNote({
  data,
}: {
  data: NonNullable<ReturnType<typeof useCashBankReconciliationState>["detail"]["data"]>;
}) {
  const { tNode } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <ErrorText role="alert" className="text-sm text-destructive">
      {tNode("cash-bank-reconciliation.ledgerClosingBalance", {
        openingVerified: String(data.balances.openingVerified),
        unverifiedEntries: data.balances.unverifiedEntries,
        otherCurrencyEntries: data.balances.otherCurrencyEntries,
      })}
    </ErrorText>
  );
}
