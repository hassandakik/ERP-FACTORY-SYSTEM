import { useQuery } from "@tanstack/react-query";
import { getJson } from "./retailInventoryTypes";
import { canUseSackFactory } from "./useSackOperatorAccess";
import type { SackManagementModel } from "./useSackManagement";

type CostRow = {
  article: string;
  barcode: string;
  amount: string | null;
  fallback: boolean;
  total: string;
};

type Props = {
  model: Partial<Pick<SackManagementModel, "companyId" | "companies">>;
  reference?: string;
  date: string;
  article?: string;
  barcode: string;
  totalCents?: number;
  quantity?: number;
};

export function productionCost(rows: CostRow[], props: Omit<Props, "model">) {
  if (!props.quantity || rows.length !== props.quantity ||
      Math.round(Number(rows[0]?.total) * 100) !== props.totalCents) return null;
  if (rows.some((row) => row.barcode === props.barcode && row.article !== props.article)) return null;
  const matches = rows.filter((row) => row.article === props.article);
  const exact = matches.filter((row) => row.barcode === props.barcode);
  const candidates = exact.length ? exact : matches;
  const cost = Number(candidates[0]?.amount);
  if (!Number.isFinite(cost) || cost <= 0 || candidates.some((row) => Number(row.amount) !== cost)) return null;
  return { cost, fallback: candidates.some((row) => row.fallback) };
}

export function SackProductionCost({ model, ...props }: Props) {
  const factories = model.companies?.filter((company) => canUseSackFactory(company)) ?? [];
  if (!model.companyId || factories.length !== 1 || !props.reference || !props.article || !props.quantity)
    return <>—</>;
  const params = new URLSearchParams({
    factoryCompanyId: String(factories[0]!.id),
    reference: props.reference,
    date: props.date,
  });
  return <InvoiceCost {...props} retail={model.companyId} query={params.toString()} />;
}

function InvoiceCost({ retail, query, ...props }: Omit<Props, "model"> & { retail: number; query: string }) {
  const result = useQuery<CostRow[]>({
    queryKey: ["sack-production-cost", retail, query],
    queryFn: () => getJson("/api/retail/sack-intake/factory-candidates?" + query),
    staleTime: 30000,
    retry: false,
  });
  if (result.isLoading) return <>…</>;
  if (result.isError) return <>Unavailable</>;
  const value = productionCost(result.data ?? [], props);
  if (!value) return <>—</>;
  return <span>USD {value.cost.toFixed(2)}{value.fallback && <small> (catalogue*)</small>}</span>;
}
