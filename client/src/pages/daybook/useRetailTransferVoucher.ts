import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { readJson, type RetailPosItem } from "@/pages/pos/retailPosTypes";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { daybookCatalog } from "@/i18n/catalog/daybook";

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
    ...RETAIL_STOCK_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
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
  const [lines, setLines] = useState<TransferItem[]>([]);
  const [notes, setNotes] = useState("");
  const [revision, setRevision] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const detail = useQuery({
    queryKey: [API.daybook.root.path, companyId, "retail-transfer-detail", transferId],
    queryFn: () => readJson<RetailTransferDocument>(url),
    staleTime: 0,
  });
  const data = detail.data;
  const load = (doc: RetailTransferDocument) => {
    setLines(doc.items);
    setNotes(doc.notes);
    setRevision(doc.revision);
  };
  useEffect(() => {
    if (data && revision === null) load(data);
  }, [data, revision]);
  const canChangeItems = editing && !!data?.canEditItems;
  const { data: choices = [], isFetching: searching } = useTransferItemChoices(
    companyId,
    data?.fromLocationId,
    search,
    canChangeItems
  );
  const save = useRecordChangeMutation({
    mutationFn: async () => {
      if (!canEdit || revision === null) throw new Error("This transfer is read-only");
      if (!lines.length || lines.some((line) => !Number.isFinite(line.quantity) || line.quantity <= 0)) {
        throw new Error("Enter valid quantities and retain at least one item");
      }
      return (
        await apiRequest("PATCH", url, {
          expectedRevision: revision,
          notes,
          items: lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
        })
      ).json() as Promise<RetailTransferDocument>;
    },
    onSuccess: async (updated) => {
      queryClient.setQueryData([API.daybook.root.path, companyId, "retail-transfer-detail", transferId], updated);
      load(updated);
      setEditing(false);
      toast({ title: t("daybook.stockTransferUpdated") });
      await invalidateAfterTransferEdit(companyId);
    },
    onError: (err: Error) =>
      toast({ title: t("daybook.transferUpdate"), description: err.message, variant: "destructive" }),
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
    ...{ detail, data, editing, items, lines, setLines, notes, setNotes, revision, search, setSearch },
    ...{ choices, searching, canChangeItems, save, resetEdit, startEdit },
  };
}
