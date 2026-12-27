// Extracted from ./FactoryFinalizedSaleReturns.tsx
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { defined } from "@shared/defined";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction, type RefreshTargets } from "@/hooks/use-save-action";
import { useCompany } from "@/contexts/CompanyContext";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getFinalizedSaleReturnCopy } from "@/i18n/factoryFinalizedSaleReturnTranslations";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { keyStartsWith } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

type Invoice = {
  id: number;
  invoiceNumber: string;
  containerNumber: string | null;
  customerName: string | null;
  grandTotal: string;
  quantity: number;
};

type Bale = {
  baleId: number;
  referenceNumber: string;
  articleCode: string | null;
  productName: string | null;
  priceUsed: string;
  weightKg: string;
  status: string;
};

type Detail = {
  order: {
    id: number;
    invoiceNumber: string;
    containerNumber: string | null;
    grandTotal: string;
    totalQtyBales: number;
  };
  bales: Bale[];
  blockedReason: string | null;
};

type ReturnHistory = {
  returnBatch: string;
  orderId: number;
  invoiceNumber: string;
  containerNumber: string | null;
  articleCode: string | null;
  productName: string | null;
  quantity: number;
  baleReferences: string;
  returnedAt: string;
  returnedBy: string;
  reason: string;
};

type ApplyResult = {
  invoiceNumber: string;
  quantity: number;
  customerCredit: string;
  snapshotUpdated: boolean;
  warning: string | null;
};

const api = "/api/factory/finalized-sale-returns";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.message || getFinalizedSaleReturnCopy(getInterfaceLanguage()).requestFailed);
  return value as T;
}

async function readReturnHistory(companyId: number, signal: AbortSignal) {
  const history = await readCompleteHistory<ReturnHistory>(
    api + "/history",
    companyId,
    (row) =>
      JSON.stringify([
        row.returnBatch,
        row.orderId,
        row.invoiceNumber,
        row.containerNumber,
        row.articleCode,
        row.productName,
      ]),
    signal
  );
  return history.items;
}

function groupBalesByArticle(bales: Bale[] | undefined, noArticle: string) {
  const byArticle = new Map<string, { name: string; code: string; bales: Bale[] }>();
  for (const bale of bales ?? []) {
    const code = bale.articleCode || noArticle;
    const name = bale.productName || code;
    const key = code + ":" + name;
    const group = byArticle.get(key) || { code, name, bales: [] };
    group.bales.push(bale);
    byArticle.set(key, group);
  }
  return [...byArticle.values()];
}

/** Everything a posted return on this order changes. */
const returnedOrderQueries = (orderId: number | null): RefreshTargets => [
  [api + "/orders"],
  [api + "/history"],
  [api + "/orders/" + orderId],
  { predicate: keyStartsWith(API.factory.customerOrders.path) },
  [API.factory.bales.path],
];

export function useFactoryFinalizedSaleReturnsState() {
  const { selectedCompany } = useCompany();
  const { language } = useApplicationLanguage();
  const copy = getFinalizedSaleReturnCopy(language);
  const [search, setSearch] = useState("");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [result, setResult] = useState<ApplyResult | null>(null);

  useEffect(() => {
    setOrderId(null);
    setSelected([]);
    setSearch("");
    setResult(null);
  }, [selectedCompany?.id]);

  const { data: invoices = [] } = useQuery<Invoice[]>({
    queryKey: companyQueryKey(api + "/orders", selectedCompany?.id, search),
    queryFn: () => fetchJson(api + "/orders?search=" + encodeURIComponent(search)),
    enabled: !!selectedCompany?.id,
  });
  const { data: detail } = useQuery<Detail>({
    queryKey: companyQueryKey(api + "/orders/" + orderId, selectedCompany?.id),
    queryFn: () => fetchJson(api + "/orders/" + orderId),
    enabled: !!selectedCompany?.id && orderId !== null,
  });
  const historyQuery = useQuery<ReturnHistory[]>({
    queryKey: companyQueryKey(api + "/history", selectedCompany?.id, "complete-history"),
    queryFn: ({ signal }) => readReturnHistory(defined(selectedCompany, "selected company").id, signal),
    enabled: !!selectedCompany?.id,
  });

  const groups = useMemo(() => groupBalesByArticle(detail?.bales, copy.noArticle), [detail?.bales, copy.noArticle]);
  const chosen = detail?.bales.filter((b) => selected.includes(b.baleId)) ?? [];
  const priced = chosen.reduce((value, bale) => value + Number(bale.priceUsed || 0), 0);

  const mutation = useSaveAction({
    mutationFn: (selection: { orderId: number | null; baleIds: number[]; expectedTotal: string }) =>
      fetchJson<ApplyResult>(api + "/apply", {
        method: "POST",
        body: JSON.stringify({
          orderId: selection.orderId,
          baleIds: selection.baleIds,
          reason: "Selected finalized sale return confirmed by the operator",
          confirmReturn: true,
          expectedTotal: selection.expectedTotal,
        }),
      }),
    invalidate: returnedOrderQueries(orderId),
    success: (response) => ({ title: copy.postedToast, description: response.quantity + " " + copy.postedToastDetail }),
    onSaved: (response) => {
      setResult(response);
      setSelected([]);
    },
    errorTitle: copy.blockedToast,
  });
  const toggleBale = (id: number, checked: boolean) =>
    setSelected((old) => (checked ? [...new Set([...old, id])] : old.filter((x) => x !== id)));
  return {
    copy,
    search,
    setSearch,
    setOrderId,
    orderId,
    setSelected,
    selected,
    setResult,
    result,
    invoices,
    detail,
    history: historyQuery.isError ? [] : (historyQuery.data ?? []),
    historyQuery,
    groups,
    chosen,
    priced,
    mutation,
    toggleBale,
  };
}
