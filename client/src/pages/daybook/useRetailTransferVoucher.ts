import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { readJson, type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";
import { refreshListsAndWait } from "@/lib/refreshGroups";

export interface TransferItem {
  variantId: number;
  quantity: number;
  name: string;
  code: string;
  barcode: string;
  color: string;
  size: string;
  imageUrls: string[];
}
export interface RetailTransferDocument {
  id: number;
  voucherNumber: string;
  voucherDate: string;
  fromLocationId: number;
  toLocationId: number;
  fromLocationName: string;
  toLocationName: string;
  notes: string;
  status: string;
  revision: number;
  canEditItems: boolean;
  items: TransferItem[];
}

const transferSchema = z.object({ lines: z.custom<TransferItem[]>(), notes: z.string() });

const RETAIL_STOCK_QUERY_KEYS = [
  "/api/net-position",
  "retail-pos-items",
  "retail-products",
  "retail-catalog-facets",
  "retail-voucher-transfer-items",
  "retail-transfer-options",
  "retail-variant-movements",
  "retail-transfer-edit-items",
];

function invalidateAfterTransferEdit(companyId: number) {
  return Promise.all([
    invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId),
    invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId),
    refreshListsAndWait(RETAIL_STOCK_QUERY_KEYS.map((key) => [key])),
  ]);
}

/** In-stock items at the transfer's source location matching the search. */
function useTransferItemChoices(
  companyId: number,
  fromLocationId: number | undefined,
  search: string,
  canChangeItems: boolean
) {
  return useQuery({
    queryKey: ["retail-transfer-edit-items", companyId, fromLocationId, search.trim()],
    queryFn: () =>
      readJson<RetailPosItem[]>(
        "/api/pos/retail/items?locationId=" +
          fromLocationId +
          "&search=" +
          encodeURIComponent(search.trim()) +
          "&limit=40"
      ),
    enabled: canChangeItems && search.trim().length > 0,
  });
}

interface RetailTransferVoucherOptions {
  companyId: number;
  transferId: number;
  initiallyEditing: boolean;
  canEdit: boolean;
}

/** The revision refuses the save when someone else changed the transfer meanwhile. */
async function patchTransfer(url: string, expectedRevision: number, notes: string, lines: TransferItem[]) {
  const items = lines.map(({ variantId, quantity }) => ({ variantId, quantity }));
  const response = await apiRequest("PATCH", url, { expectedRevision, notes, items });
  return response.json() as Promise<RetailTransferDocument>;
}

/** State, lookups and the revision-checked save behind the Retail stock transfer voucher dialog. */
export function useRetailTransferVoucher({
  companyId,
  transferId,
  initiallyEditing,
  canEdit,
}: RetailTransferVoucherOptions) {
  const { t } = useModuleTranslation(daybookCatalog);
  const url = "/api/daybook/retail-transfers/" + transferId;
  const { toast } = useToast();
  const [editing, setEditing] = useState(initiallyEditing && canEdit);
  const form = useFormDialogForm(transferSchema, { lines: [], notes: "" });
  const [lines, setLines] = useFormDialogValue(form, "lines");
  const [notes, setNotes] = useFormDialogValue(form, "notes");
  const [revision, setRevision] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const detail = useQuery({
    queryKey: [API.daybook.root.path, companyId, "retail-transfer-detail", transferId],
    queryFn: () => readJson<RetailTransferDocument>(url),
    staleTime: 0,
  });
  const data = detail.data;
  const load = useCallback(
    (doc: RetailTransferDocument) => {
      form.reset({ lines: doc.items, notes: doc.notes });
      setRevision(doc.revision);
    },
    [form]
  );
  useEffect(() => {
    if (data && revision === null) load(data);
  }, [data, revision, load]);
  const canChangeItems = editing && !!data?.canEditItems;
  const { data: choices = [], isFetching: searching } = useTransferItemChoices(
    companyId,
    data?.fromLocationId,
    search,
    canChangeItems
  );
  const save = useRecordChangeMutation({
    mutationFn: async () => {
      if (!canEdit || revision === null) throw new Error(t("daybook.thisTransferIsRead"));
      if (!lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
        throw new Error(t("daybook.enterValidQuantitiesAnd"));
      }
      return patchTransfer(url, revision, notes, lines);
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData([API.daybook.root.path, companyId, "retail-transfer-detail", transferId], updated);
      load(updated);
      setEditing(false);
      toast({ title: t("daybook.stockTransferUpdated") });
      await invalidateAfterTransferEdit(companyId);
    },
    onError: saveErrorToast(toast, { title: t("daybook.transferUpdate") }),
  });
  const resetEdit = () => {
    if (!data) return;
    load(data);
    setSearch("");
    setEditing(false);
  };
  const startEdit = (doc: RetailTransferDocument) => {
    load(doc);
    setEditing(true);
  };
  const items = editing ? lines : (data?.items ?? []);
  return {
    form,
    ...{ detail, data, editing, items, lines, setLines, notes, setNotes, revision, search, setSearch },
    ...{ choices, searching, canChangeItems, save, resetEdit, startEdit },
  };
}
