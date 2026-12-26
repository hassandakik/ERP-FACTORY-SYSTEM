// Extracted from ./FactorySheetsAndSacks.tsx to keep that module under the source-size cap.
import { TYPE_LABELS } from "./utils";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus } from "lucide-react";
import type { SheetsAndSacksItem } from "./types";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { isFactoryHubAccessReady } from "../FactoryHubAccessState";

const SHEETS_TABS = ["stock", "movements"] as const;
type SheetsTab = (typeof SHEETS_TABS)[number];
import type { RouteComponentProps } from "wouter";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";
/** Routed standalone (receives route props) or embedded as a hub tab panel. */
export type EmbeddablePageProps = { embedded?: boolean } & Partial<RouteComponentProps>;

// Presentation preferences only. The data model, financial calculations, and stock APIs are unchanged.
export const OPTIONAL_COLUMNS = [
  {
    key: "type",
    get label() {
      return factoryStockText("factory-stock.type");
    },
  },
  {
    key: "size",
    get label() {
      return factoryStockText("factory-stock.sizeWeight");
    },
  },
  {
    key: "packs",
    get label() {
      return factoryStockText("factory-stock.qtyPacks");
    },
  },
  {
    key: "perPack",
    get label() {
      return factoryStockText("factory-stock.pack");
    },
  },
  {
    key: "pieces",
    get label() {
      return factoryStockText("factory-stock.totalPcs");
    },
  },
  {
    key: "price",
    get label() {
      return factoryStockText("factory-stock.pricePc");
    },
  },
  {
    key: "value",
    get label() {
      return factoryStockText("factory-stock.totalValue");
    },
  },
  {
    key: "notes",
    get label() {
      return factoryStockText("factory-stock.notes");
    },
  },
] as const;

type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number]["key"];

const COLUMN_STORAGE_KEY = "factory:sheets-sacks:visible-columns:v1";
const emptyItems: SheetsAndSacksItem[] = [];

function csvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");
  // Do not let user-controlled names or notes become spreadsheet formulas.
  const safe = /^[=+@\t\r]/.test(text) || /^-\D/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function useFactorySheetsAndSacksState({ embedded = false }: EmbeddablePageProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editItem, setEditItem] = useState<SheetsAndSacksItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<SheetsAndSacksItem | null>(null);
  const [deductItem, setDeductItem] = useState<SheetsAndSacksItem | null>(null);
  const [restockItem, setRestockItem] = useState<SheetsAndSacksItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState<OptionalColumn[]>(() => {
    try {
      const raw = window.localStorage.getItem(COLUMN_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? OPTIONAL_COLUMNS.filter((col) => parsed.includes(col.key)).map((col) => col.key)
        : [];
    } catch {
      return [];
    }
  });
  const columnVisible = (key: OptionalColumn) => !hiddenColumns.includes(key);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(hiddenColumns));
    } catch {
      // Storage can be unavailable in private browsing; the current view still works.
    }
  }, [hiddenColumns]);

  const itemsQuery = useQuery<SheetsAndSacksItem[]>({
    queryKey: companyQueryKey("/api/factory/sheets-sacks", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const items = itemsQuery.data ?? emptyItems;

  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 30000,
  });

  const myAccess = accessQuery.data;
  const accessReady = isFactoryHubAccessReady(accessQuery, selectedCompany?.id);
  const hasFactoryAccess = accessReady && myAccess?.hasFactoryAccess === true;
  const recordChanges = useExistingRecordChangeAccess();
  // View Only and Create Only never add, edit, deduct, restock or delete stock items:
  // new items are not a verified Create Only signature. The server refuses them too.
  const canEdit = Boolean(
    recordChanges.allowed &&
    hasFactoryAccess &&
    (myAccess?.fullAccess || myAccess?.pageKeys.includes("factory/sheets-sacks"))
  );
  const hiddenTabs = hasFactoryAccess
    ? myAccess.hiddenCostFields
    : ["hide_tab_sheets_stock", "hide_tab_sheets_movements"];
  const showStock = !hiddenTabs.includes("hide_tab_sheets_stock");
  const showMovements = !hiddenTabs.includes("hide_tab_sheets_movements");
  const visibleTabs = [showStock ? "stock" : null, showMovements ? "movements" : null].filter(
    (value): value is SheetsTab => value !== null
  );
  const [activeTab, setActiveTab] = useHubQueryState<SheetsTab>({
    key: "tab",
    allowedValues: visibleTabs,
    knownValues: SHEETS_TABS,
    defaultValue: "stock",
    enabled: accessReady,
    parentSection: embedded ? "sheets-sacks" : undefined,
  });
  const effectiveTab = visibleTabs.includes(activeTab) ? activeTab : visibleTabs[0];

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/factory/sheets-sacks/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/sheets-sacks"] });
      toast({ title: t("factory-stock.itemDeleted") });
      setDeleteItem(null);
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.deleteFailed") }),
  });

  const filtered = useMemo(() => {
    let result = items;
    if (typeFilter !== "all") result = result.filter((i) => i.type === typeFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.size || "").toLowerCase().includes(q) ||
          (i.notes || "").toLowerCase().includes(q)
      );
    }
    return result;
  }, [items, typeFilter, search]);

  const stats = useMemo(() => {
    const sheets = items.filter((i) => i.type === "Sheet");
    const sacks = items.filter((i) => i.type === "Sack");
    const totalValue = items.reduce((s, i) => s + parseFloat(i.quantity || "0") * parseFloat(i.unitPrice || "0"), 0);
    const sheetValue = sheets.reduce((s, i) => s + parseFloat(i.quantity || "0") * parseFloat(i.unitPrice || "0"), 0);
    const sackValue = sacks.reduce((s, i) => s + parseFloat(i.quantity || "0") * parseFloat(i.unitPrice || "0"), 0);
    return { sheets: sheets.length, sacks: sacks.length, totalValue, sheetValue, sackValue };
  }, [items]);

  // Column totals for the filtered view
  const colTotals = useMemo(() => {
    let packQty = 0,
      pcs = 0,
      value = 0;
    for (const i of filtered) {
      if (i.packQty != null) packQty += i.packQty;
      pcs += parseFloat(i.quantity || "0");
      value += parseFloat(i.quantity || "0") * parseFloat(i.unitPrice || "0");
    }
    return { packQty, pcs, value };
  }, [filtered]);

  const allVisibleSelected = filtered.length > 0 && filtered.every((i) => selectedIds.includes(i.id));
  const someVisibleSelected = filtered.some((i) => selectedIds.includes(i.id));
  const selectedVisibleCount = filtered.filter((i) => selectedIds.includes(i.id)).length;

  const toggleVisibleSelection = (checked: boolean) => {
    const visibleIds = new Set(filtered.map((i) => i.id));
    setSelectedIds((ids) =>
      checked ? [...new Set([...ids, ...visibleIds])] : ids.filter((id) => !visibleIds.has(id))
    );
  };

  const exportStock = () => {
    const selected = filtered.filter((item) => selectedIds.includes(item.id));
    const rows = selected.length ? selected : filtered;
    const columns: Array<{ key: string; label: string; value: (item: SheetsAndSacksItem) => string | number | null }> =
      [
        { key: "name", label: t("factory-stock.name"), value: (item) => item.name },
        { key: "type", label: t("factory-stock.type"), value: (item) => TYPE_LABELS[item.type] ?? item.type },
        { key: "size", label: t("factory-stock.sizeWeight"), value: (item) => item.size },
        { key: "packs", label: t("factory-stock.qtyPacks"), value: (item) => item.packQty },
        { key: "perPack", label: t("factory-stock.pack"), value: (item) => item.pcsPerPack },
        { key: "pieces", label: t("factory-stock.totalPcs"), value: (item) => item.quantity },
        { key: "price", label: t("factory-stock.pricePc"), value: (item) => item.unitPrice },
        {
          key: "value",
          label: t("factory-stock.totalValue"),
          value: (item) => Number(item.quantity || 0) * Number(item.unitPrice || 0),
        },
        { key: "notes", label: t("factory-stock.notes"), value: (item) => item.notes },
      ];
    const shown = columns.filter((column) => column.key === "name" || columnVisible(column.key as OptionalColumn));
    const csv = [
      shown.map((column) => csvCell(column.label)).join(","),
      ...rows.map((item) => shown.map((column) => csvCell(column.value(item))).join(",")),
    ].join("\r\n");
    downloadBlob(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      exportFileName("sheets sacks stock", "csv")
    );
  };

  const typeBadge = (type: string) => (
    <Badge
      variant="secondary"
      className={
        type === "Sheet"
          ? "border-transparent bg-info-soft text-info-soft-foreground"
          : type === "Sack"
            ? "bg-warning-soft text-warning-soft-foreground"
            : "bg-muted text-muted-foreground"
      }
    >
      {TYPE_LABELS[type] ?? type}
    </Badge>
  );

  const addItemButton = <AddItemButton setShowAddDialog={setShowAddDialog} />;
  return {
    addItemButton,
    allVisibleSelected,
    canEdit,
    colTotals,
    columnVisible,
    deductItem,
    deleteItem,
    deleteMutation,
    editItem,
    effectiveTab,
    embedded,
    exportStock,
    filtered,
    accessQuery,
    accessReady,
    companyId: selectedCompany?.id,
    itemsQuery,
    items,
    restockItem,
    search,
    selectedIds,
    selectedVisibleCount,
    setActiveTab,
    setDeductItem,
    setDeleteItem,
    setEditItem,
    setHiddenColumns,
    setRestockItem,
    setSearch,
    setSelectedIds,
    setShowAddDialog,
    setTypeFilter,
    showAddDialog,
    showMovements,
    showStock,
    someVisibleSelected,
    stats,
    toggleVisibleSelection,
    typeBadge,
    typeFilter,
  };
}

function AddItemButton({ setShowAddDialog }: { setShowAddDialog: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Button
      onClick={() => setShowAddDialog(true)}
      data-testid="button-add-item"
      className="h-10 rounded-xl bg-blue-600 px-5 font-semibold text-white shadow-md shadow-indigo-600/20 hover:bg-blue-700 "
    >
      <Plus className="me-2 h-4 w-4" /> {t("factory-stock.addItem")}
    </Button>
  );
}
