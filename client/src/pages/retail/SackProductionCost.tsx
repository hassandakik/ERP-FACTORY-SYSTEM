import { API } from "@/lib/api/endpoints";
import { allocateSackInvoiceCents } from "@shared/retailSackInvoiceAllocation";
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
  charges: string;
};

type Props = {
  model: Partial<Pick<SackManagementModel, "companyId" | "companies">>;
  reference?: string;
  date: string;
  article?: string;
  barcode: string;
  totalCents?: number;
  quantity?: number;
  index?: number;
};

export function productionCost(rows: CostRow[], props: Omit<Props, "model">) {
  if (
    !props.quantity ||
    rows.length !== props.quantity ||
    Math.round(Number(rows[0]?.total) * 100) !== props.totalCents
  )
    return null;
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
  const factory = factories.length === 1 ? factories[0] : undefined;
  if (!model.companyId || !factory || !props.reference || !props.article || !props.quantity) return <>—</>;
  const params = new URLSearchParams({
    factoryCompanyId: String(factory.id),
    reference: props.reference,
    date: props.date,
  });
  return <InvoiceCost {...props} retail={model.companyId} query={params.toString()} />;
}

function InvoiceCost({ retail, query, ...props }: Omit<Props, "model"> & { retail: number; query: string }) {
  const result = useQuery<CostRow[]>({
    queryKey: ["sack-production-cost", retail, query],
    queryFn: () => getJson(API.retailSackIntake.factoryCandidates.path + "?" + query),
    staleTime: 30000,
    retry: false,
  });
  if (result.isLoading) return <>…</>;
  if (result.isError) return <>Unavailable</>;
  const value = productionCost(result.data ?? [], props);
  if (!value) return <>—</>;
  const share = chargeShare(result.data?.[0]?.charges, props);
  if (share === null) return <>—</>;
  const landed = Math.round(value.cost * 100) + share;
  if (landed < 0) return <>—</>;
  return (
    <div>
      USD {(landed / 100).toFixed(2)}
      <small className="block text-muted-foreground">
        {value.cost.toFixed(2)}
        {value.fallback && " (catalogue*)"} {share < 0 ? "−" : "+"} {(Math.abs(share) / 100).toFixed(2)}
      </small>
    </div>
  );
}

function chargeShare(rawCharges: string | undefined, props: Pick<Props, "index" | "quantity">) {
  const charges = Math.round(Number(rawCharges) * 100);
  const index = Number(props.index) - 1;
  if (
    !Number.isSafeInteger(charges) ||
    Math.abs(charges) > 1e12 ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= (props.quantity ?? 0) ||
    Number(props.quantity) > 250
  )
    return null;
  const cents = allocateSackInvoiceCents(Array(Number(props.quantity)).fill(0), Math.abs(charges))[index];
  if (cents === undefined) return null;
  return Math.sign(charges) * cents;
}
