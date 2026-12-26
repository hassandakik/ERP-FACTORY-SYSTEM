import { API } from "@/lib/api/endpoints";
import { formatNumber } from "@/lib/format/numbers";
import { DataTable } from "@/components/ui/data-table";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/page-state";
import { formerStatementTables, type FormerRentalStatement, type StatementTable } from "@shared/formerRentalStatement";
import type { Contract } from "../types";
import { formerLedgerView } from "../formerLedgerView";
import { LedgerView } from "./LedgerView";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

const display = (value: string | number) =>
  typeof value === "number" ? formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : value;

function StatementSection({ table }: { table: StatementTable }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{table.title}</h3>
      <DataTable
        rows={table.rows}
        rowKey={(_, i) => i}
        emptyMessage={t("property-rental.noRecordedActivity")}
        columns={table.headers.map((header, index) => ({
          id: String(index),
          header,
          cell: (row: StatementTable["rows"][number]) => (
            <span className="whitespace-pre-wrap">{display(row[index])}</span>
          ),
        }))}
      />
    </section>
  );
}
export function FormerTenantHistory({
  unitId,
  companyId,
  contracts,
}: {
  unitId: number;
  companyId: number;
  contracts: Contract[] | undefined;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const ended = (contracts ?? []).filter(
    (c) => c.unitId === unitId && c.status === "ENDED" && (c.companyId == null || c.companyId === companyId)
  );
  const selected = ended.find((c) => c.id === selectedId);
  if (selected)
    return (
      <FormerStatement
        key={selected.id}
        contract={selected}
        unitId={unitId}
        companyId={companyId}
        onBack={() => setSelectedId(null)}
      />
    );
  if (!contracts)
    return (
      <p role="alert" className="p-3 text-sm">
        {t("property-rental.unableToLoadTenant")}
      </p>
    );
  return (
    <div className="space-y-2 pt-3">
      <h3 className="font-semibold">{t("property-rental.formerTenants")}</h3>
      {!ended.length && <p className="text-sm text-muted-foreground">{t("property-rental.noEndedContractsFor")}</p>}
      {ended.map((c) => (
        <button
          type="button"
          key={c.id}
          onClick={() => setSelectedId(c.id)}
          className="w-full rounded-md border p-3 text-start hover:bg-muted/40 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <span className="font-semibold">{c.tenantName}</span>
            <span className="block text-xs text-muted-foreground">
              {tNode("property-rental.contract3", {
                startDate: c.startDate,
                endDate: c.endDate ?? t("property-rental.endDateNotRecorded"),
                id: c.id,
              })}
            </span>
          </span>
          <span className="text-sm text-primary">{t("property-rental.viewStatement")}</span>
        </button>
      ))}
    </div>
  );
}

function FormerStatement({
  contract,
  companyId,
  unitId,
  onBack,
}: {
  contract: Contract;
  companyId: number;
  unitId: number;
  onBack: () => void;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  const { data, isLoading, isError, refetch } = useQuery<FormerRentalStatement>({
    queryKey: ["former-rental-statement", companyId, unitId, contract.id],
    queryFn: async ({ signal }) => {
      const statement = (await readApiJson(
        `${API.properties.rental.path}/units/${unitId}/detail?formerContractId=${contract.id}`,
        { signal, on401: "throw" }
      )) as FormerRentalStatement;
      if (
        statement.tenant.companyId !== companyId ||
        statement.tenant.unitId !== unitId ||
        statement.tenant.contractId !== contract.id
      )
        throw new Error(propertyRentalText("property-rental.statementScopeChanged"));
      return statement;
    },
  });
  return (
    <div className="space-y-3 pt-3">
      <Button variant="outline" size="sm" onClick={onBack}>
        {t("property-rental.backToFormerTenants")}
      </Button>
      {isLoading ? (
        <LoadingState title={t("property-rental.loadingStatement")} />
      ) : isError || !data ? (
        <div role="alert">
          <p>{t("property-rental.unableToLoadThis")}</p>
          <button className="underline" onClick={() => void refetch()}>
            {t("property-rental.retry")}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tNode("property-rental.endedContractReadOnly", {
              id: contract.id,
              startDate: data.tenant.startDate,
              endDate: data.tenant.endDate ?? t("property-rental.endDateNotRecorded"),
            })}
          </p>
          {data.allocationMismatch && (
            <p role="alert" className="text-sm text-warning-soft-foreground">
              {t("property-rental.storedPaidAmountsDiffer")}
            </p>
          )}
          <LedgerView {...formerLedgerView(data, contract)} unitId={unitId} readOnly formerStatement={data} />
          <details className="rounded-md border p-3 space-y-3">
            <summary className="cursor-pointer font-semibold">
              {t("property-rental.historicalAccountingEvidenceAn")}
            </summary>
            {formerStatementTables(data)
              .filter((_, i) => i !== 1)
              .map((table) => (
                <StatementSection key={table.title} table={table} />
              ))}
          </details>
        </>
      )}
    </div>
  );
}
