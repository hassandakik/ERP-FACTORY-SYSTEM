import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/ui/data-table";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/page-state";
import { Search, History } from "lucide-react";
import type { FormerTenant } from "@shared/formerRentalStatement";
import { FormerTenantStatementDialog } from "./FormerTenantStatementDialog";

export default function FormerTenants() {
  const { selectedCompany } = useCompany();
  if (!selectedCompany || selectedCompany.companyType !== "properties") return null;
  return <FormerTenantsContent key={selectedCompany.id} companyId={selectedCompany.id} />;
}
function FormerTenantsContent({ companyId }: { companyId: number }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<FormerTenant | null>(null);
  const { data, isLoading, isError, refetch } = useQuery<FormerTenant[]>({
    queryKey: ["former-rental-tenants", companyId],
    queryFn: async ({ signal }) => {
      const tenants = (await readApiJson("/api/properties/rental/units?history=ended", {
        signal,
        on401: "throw",
      })) as FormerTenant[];
      if (tenants.some((t) => t.companyId !== companyId)) throw new Error("Company scope changed");
      return tenants;
    },
  });
  const rows = (data ?? []).filter((t) =>
    [t.tenantName, t.unitNumber, t.locationGroup, t.unitType, String(t.contractId)]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );
  return (
    <div className="space-y-4">
      <PageHeader
        title="Former Tenants"
        icon={<History />}
        subtitle="Ended contracts and their historical statements."
      />
      <div className="relative max-w-md">
        <Search className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          className="ps-9"
          aria-label="Search former tenants"
          placeholder="Search tenant, warehouse or contract…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {isLoading ? (
        <LoadingState title="Loading former tenants…" />
      ) : isError ? (
        <div role="alert">
          <p>Unable to load former tenants.</p>
          <Button variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <FormerTenantTable rows={rows} search={search} setSelected={setSelected} />
      )}
      {selected && (
        <FormerTenantStatementDialog
          key={selected.contractId}
          tenant={selected}
          companyId={companyId}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function FormerTenantTable({
  rows,
  search,
  setSelected,
}: {
  rows: FormerTenant[];
  search: string;
  setSelected: (tenant: FormerTenant) => void;
}) {
  return (
    <DataTable
      rows={rows}
      rowKey={(t) => t.contractId}
      emptyMessage={search ? "No matching former tenants." : "No ended contracts."}
      columns={[
        { id: "tenant", header: "Tenant", cell: (t) => t.tenantName },
        {
          id: "unit",
          header: "Unit",
          cell: (t) => (
            <>
              {t.locationGroup} / {t.unitNumber}
              <div className="text-xs text-muted-foreground">{t.unitType}</div>
            </>
          ),
        },
        { id: "contract", header: "Contract", cell: (t) => "#" + t.contractId },
        { id: "start", header: "Start", cell: (t) => t.startDate },
        { id: "end", header: "End", cell: (t) => t.endDate ?? "—" },
        {
          id: "statement",
          header: "Statement",
          phone: "actions",
          cell: (t) => (
            <Button variant="outline" size="sm" onClick={() => setSelected(t)}>
              View statement
            </Button>
          ),
        },
      ]}
    />
  );
}
