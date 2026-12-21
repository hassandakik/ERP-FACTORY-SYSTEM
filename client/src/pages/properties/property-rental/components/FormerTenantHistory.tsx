import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { API } from "@/lib/api/endpoints";
import { apiGet } from "@/lib/api/request";
import { LoadingState } from "@/components/ui/page-state";
import { formerStatementTables, type FormerRentalStatement, type StatementTable } from "@shared/formerRentalStatement";
import type { Contract } from "../types";
import { formerLedgerView } from "../formerLedgerView";
import { LedgerView } from "./LedgerView";

const display = (value: string | number) =>
  typeof value === "number"
    ? value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : value;

type StatementRow = StatementTable["rows"][number];

function StatementSection({ table }: { table: StatementTable }) {
  const columns = table.headers.map((header, n) => ({
    id: `${n}:${header}`,
    header,
    value: (row: StatementRow) => row[n],
    format: (value: unknown) => display(typeof value === "number" ? value : String(value ?? "")),
  }));
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{table.title}</h3>
      <DataTable columns={columns} rows={table.rows} rowKey={(_row, i) => i} emptyMessage="No recorded activity." />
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
        Unable to load tenant history. Close and reopen the unit to retry.
      </p>
    );
  return (
    <div className="space-y-2 pt-3">
      <h3 className="font-semibold">Former Tenants</h3>
      {!ended.length && <p className="text-sm text-muted-foreground">No ended contracts for this unit.</p>}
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
              {c.startDate} — {c.endDate ?? "End date not recorded"} · Contract #{c.id}
            </span>
          </span>
          <span className="text-sm text-primary">View statement</span>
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
  const { data, isLoading, isError, refetch } = useQuery<FormerRentalStatement>({
    queryKey: ["former-rental-statement", companyId, unitId, contract.id],
    queryFn: async ({ signal }) => {
      const statement = await apiGet<FormerRentalStatement>(`${API.properties.rental.path}/units/${unitId}/detail`, {
        query: { formerContractId: contract.id },
        signal,
      });
      if (
        statement.tenant.companyId !== companyId ||
        statement.tenant.unitId !== unitId ||
        statement.tenant.contractId !== contract.id
      )
        throw new Error("Statement scope changed");
      return statement;
    },
  });
  return (
    <div className="space-y-3 pt-3">
      <Button variant="outline" size="sm" onClick={onBack}>
        Back to Former Tenants
      </Button>
      {isLoading ? (
        <LoadingState title="Loading statement…" />
      ) : isError || !data ? (
        <div role="alert">
          <p>Unable to load this historical statement.</p>
          <button className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Ended contract #{contract.id} · {data.tenant.startDate} — {data.tenant.endDate ?? "End date not recorded"} ·
            Read-only
          </p>
          {data.allocationMismatch && (
            <p role="alert" className="text-sm text-amber-600">
              Stored paid amounts differ from payment evidence. Review the historical ledger and payment activity
              separately.
            </p>
          )}
          <LedgerView {...formerLedgerView(data, contract)} unitId={unitId} readOnly formerStatement={data} />
          <details className="rounded-md border p-3 space-y-3">
            <summary className="cursor-pointer font-semibold">
              Historical accounting evidence and guarantee vouchers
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
