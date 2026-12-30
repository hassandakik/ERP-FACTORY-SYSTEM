// Extracted from ./LinkedTradesEditor.tsx to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { propertiesContainerIntercompanyText } from "@/i18n/propertiesContainerIntercompanyTranslations";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { BASE, json, type TradeRow } from "./useLinkedTradesEditorContentStateHelpers";
import { useLinkedPriceEdit } from "./useLinkedPriceEdit";
import { useSharedInvoiceConfirmation } from "./useSharedInvoiceConfirmation";
import { useSharedInvoiceLookup, useSharedInvoiceRedistribution } from "./useSharedInvoiceRedistribution";
export { toCents } from "./useLinkedTradesEditorContentStateHelpers";

export function useLinkedTradesEditorContentState({
  physicalContainerId,
  embedded = false,
}: { physicalContainerId?: number; embedded?: boolean } = {}) {
  const { selectedCompany } = useCompany();
  const copy = propertiesContainerIntercompanyText(useApplicationLanguageCode());
  const companyId = Number(selectedCompany?.id || 0);
  const isProperties = selectedCompany?.companyType === "properties";
  const scopeKey = `${companyId}:${physicalContainerId ?? ""}`;
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [scopeKey]);

  const list = useQuery<{ trades: TradeRow[] }>({
    queryKey: companyQueryKey(BASE + "/linked-trades", companyId, physicalContainerId ?? "all"),
    enabled: companyId > 0,
    queryFn: () =>
      json(BASE + "/linked-trades" + (physicalContainerId ? "?physicalContainerId=" + physicalContainerId : "")),
    retry: false,
  });
  const trades = physicalContainerId
    ? (list.data?.trades ?? []).filter((row) => row.physicalContainerId === physicalContainerId)
    : (list.data?.trades ?? []);
  const scopedTradeId = physicalContainerId ? trades[0]?.tradeId : undefined;
  useEffect(() => {
    if (physicalContainerId && list.data) setSelected(scopedTradeId ?? null);
  }, [physicalContainerId, list.data, scopedTradeId]);
  const validScopedSelection = !physicalContainerId || trades.some((row) => row.tradeId === selected);

  const priceEdit = useLinkedPriceEdit({ companyId, selected, validScopedSelection, scopeKey });
  const lookup = useSharedInvoiceLookup(scopeKey);
  const confirmation = useSharedInvoiceConfirmation({
    companyId,
    canChooseCreditor: isProperties && hasRolePermission(selectedCompany?.role, "company.owner_or_developer"),
    scopedTradeId,
    scopeKey,
    onConfirmed: (invoiceId) => {
      lookup.setInvoiceNumber(String(invoiceId));
      lookup.setLookupId(invoiceId);
    },
  });
  const redistribution = useSharedInvoiceRedistribution({
    companyId,
    lookupId: lookup.lookupId,
    chargeDate: confirmation.chargeDate,
    scopeKey,
  });

  return {
    ...priceEdit,
    ...confirmation,
    ...redistribution,
    copy,
    editTrades: trades,
    embedded,
    invoiceNumber: lookup.invoiceNumber,
    isProperties,
    list,
    selected,
    setInvoiceNumber: lookup.setInvoiceNumber,
    setLookupId: lookup.setLookupId,
    setSelected,
    trades,
    validScopedSelection,
  };
}
