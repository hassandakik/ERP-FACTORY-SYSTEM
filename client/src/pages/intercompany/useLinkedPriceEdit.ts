/** Price edits of one linked purchase, posted in both companies at once. */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSaveAction } from "@/hooks/use-save-action";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import {
  BASE,
  invalidateLinkedTradeLists,
  json,
  key,
  today,
  type EditableLine,
  type TradeDetail,
} from "./useLinkedTradesEditorContentStateHelpers";
import { intercompanyText } from "@/i18n/catalog/intercompany";

export function useLinkedPriceEdit({
  companyId,
  selected,
  validScopedSelection,
  scopeKey,
}: {
  companyId: number;
  selected: number | null;
  validScopedSelection: boolean;
  /** Changes with the company or container shown; unsaved rows belong to one scope. */
  scopeKey: string;
}) {
  const [rows, setRows] = useState<EditableLine[]>([]);
  const [reason, setReason] = useState("Correct confirmed supplier purchase pricing");
  const [postingDate, setPostingDate] = useState(today);
  useEffect(() => setRows([]), [scopeKey]);

  const detail = useQuery<TradeDetail>({
    queryKey: companyQueryKey(BASE + "/linked-trades/" + selected, companyId),
    enabled: companyId > 0 && selected != null && validScopedSelection,
    queryFn: () => json(BASE + "/linked-trades/" + selected),
    retry: false,
  });
  useEffect(() => {
    if (detail.data)
      setRows(
        detail.data.lines.map((line) => ({
          lineLinkId: line.lineLinkId,
          quantity: line.quantity,
          rate: line.rate,
          itemName: line.itemName,
        }))
      );
  }, [detail.data]);
  const editMutation = useSaveAction({
    mutationFn: async () => {
      if (!selected || !detail.data || !validScopedSelection)
        throw new Error(intercompanyText("intercompany.selectAVerifiedLinked"));
      const response = await apiRequest("PATCH", BASE + "/linked-trades/" + selected, {
        expectedVersion: detail.data.version,
        requestKey: key(),
        postingDate,
        reason: reason.trim(),
        lines: rows,
      });
      return response.json();
    },
    invalidate: [companyQueryKey(BASE + "/linked-trades/" + selected, companyId), [API.vouchers.root.path]],
    success: {
      title: intercompanyText("intercompany.bothCompaniesSynchronized"),
      description: intercompanyText("intercompany.thePriceAdjustmentAnd"),
    },
    onSaved: () => {
      invalidateLinkedTradeLists(companyId);
    },
    errorTitle: intercompanyText("intercompany.editRefused"),
  });
  return { detail, editMutation, postingDate, reason, rows, setPostingDate, setReason, setRows };
}
