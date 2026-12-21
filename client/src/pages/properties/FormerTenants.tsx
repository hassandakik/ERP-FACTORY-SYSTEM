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
      const response = await fetch("/api/properties/rental/units?history=ended", { credentials: "include", signal });
      if (!response.ok) throw new Error("Unable to load former tenants");
      const tenants = await response.json() as FormerTenant[];
      if (tenants.some(t => t.companyId !== companyId)) throw new Error("Company scope changed");
      return tenants;
    },
  });
  const rows = (data ?? []).filter(t => [t.tenantName,t.unitNumber,t.locationGroup,t.unitType,String(t.contractId)]
    .join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="space-y-4">
    <div className="flex gap-3 items-center"><History className="h-6 w-6 text-primary" /><div>
      <h1 className="text-2xl font-bold">Former Tenants</h1>
      <p className="text-muted-foreground text-sm">Ended contracts and their historical statements.</p>
    </div></div>
    <div className="relative max-w-md"><Search className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
      <Input className="ps-9" aria-label="Search former tenants" placeholder="Search tenant, warehouse or contract…" value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    {isLoading ? <LoadingState title="Loading former tenants…" /> : isError ?
      <div role="alert"><p>Unable to load former tenants.</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div> :
      <div className="overflow-x-auto border rounded-lg"><table className="w-full text-sm">
        <thead className="bg-muted/50"><tr>{["Tenant","Unit","Contract","Start","End","Statement"].map(h => <th key={h} className="p-3 text-start">{h}</th>)}</tr></thead>
        <tbody>{rows.length ? rows.map(t => <tr key={t.contractId} className="border-t hover:bg-muted/20">
          <td className="p-3 font-medium">{t.tenantName}</td><td className="p-3">{t.locationGroup} / {t.unitNumber}<div className="text-xs text-muted-foreground">{t.unitType}</div></td>
          <td className="p-3">#{t.contractId}</td><td className="p-3 whitespace-nowrap">{t.startDate}</td><td className="p-3 whitespace-nowrap">{t.endDate ?? "—"}</td>
          <td className="p-3"><Button variant="outline" size="sm" onClick={() => setSelected(t)}>View statement</Button></td>
        </tr>) : <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">{search ? "No matching former tenants." : "No ended contracts."}</td></tr>}</tbody>
      </table></div>}
    {selected && <FormerTenantStatementDialog key={selected.contractId} tenant={selected} companyId={companyId} onClose={() => setSelected(null)} />}
  </div>;
}
