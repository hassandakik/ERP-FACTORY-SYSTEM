// Extracted from ./ProfessionalFinancialStatements.tsx
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { get, type Package } from "./ProfessionalFinancialStatementsExportedCsv";

export function useProfessionalFinancialStatementsPart1() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [compare, setCompare] = useState(true);
  const [tab, setTab] = useState<"income" | "balance" | "equity" | "cash" | "notes">("income");
  const params = new URLSearchParams({ compare: String(compare) });
  if (start) params.set("fromDate", start);
  if (end) params.set("asOfDate", end);
  const data = useQuery<Package>({
    queryKey: ["/api/accounting/statements/professional", companyId, start, end, compare],
    queryFn: () => get("/api/accounting/statements/professional?" + params),
    enabled: !!companyId,
    retry: false,
  });
  const pkg = data.data,
    now = pkg?.current,
    prior = pkg?.comparison;
  return { selectedCompany, start, setStart, end, setEnd, compare, setCompare, tab, setTab, data, pkg, now, prior };
}
