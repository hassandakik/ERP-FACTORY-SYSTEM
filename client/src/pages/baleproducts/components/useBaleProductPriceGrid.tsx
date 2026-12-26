import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { baleproductsCatalog, baleproductsText } from "@/i18n/catalog/baleproducts";

type PriceField = "productionPrice" | "sellingPrice";
type PriceCell = { id: number; field: PriceField; value: string };
type PriceWrite = { value: string; status: "saving" | "failed" };
const priceKey = (id: number, field: PriceField) => `${id}:${field}`;

function usePriceState(
  rows: FactoryBaleProduct[],
  canEditProducts: boolean,
  hideAvgRate: boolean,
  hideSellingPriceBP: boolean
) {
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { toast } = useToast();
  const fields: PriceField[] = [];
  if (!hideAvgRate) fields.push("productionPrice");
  if (!hideSellingPriceBP) fields.push("sellingPrice");
  const [edit, setEdit] = useState<PriceCell | null>(null);
  const [writes, setWrites] = useState<Record<string, PriceWrite>>({});
  const writesRef = useRef<Record<string, PriceWrite>>({});
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const companyId = selectedCompany?.id;
  const updateWrite = (key: string, write?: PriceWrite) => {
    const next = { ...writesRef.current };
    if (write) next[key] = write;
    else delete next[key];
    writesRef.current = next;
    if (mounted.current) setWrites(next);
  };
  const mounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const editKey = edit ? `${edit.id}:${edit.field}` : null;
  const recordChanges = useExistingRecordChangeAccess();
  const canEdit = recordChanges.allowed && canEditProducts && Boolean(selectedCompany?.id);

  usePriceFocusAndRefresh({ mounted, companyId, refreshTimer, inputRef, editKey });
  useEffect(() => {
    if (
      edit &&
      (!canEdit ||
        (edit.field === "productionPrice" ? hideAvgRate : hideSellingPriceBP) ||
        !rows.some((p) => p.id === edit.id))
    ) {
      setEdit(null);
    }
  }, [edit, canEdit, hideAvgRate, hideSellingPriceBP, rows]);

  const cellFor = (product: FactoryBaleProduct, field: PriceField): PriceCell => ({
    id: product.id,
    field,
    value: writesRef.current[priceKey(product.id, field)]?.value ?? product[field] ?? "0",
  });

  return {
    companyId,
    toast,
    modeApiRequest,
    edit,
    setEdit,
    writes,
    writesRef,
    refreshTimer,
    updateWrite,
    mounted,
    inputRef,
    tableRef,
    canEdit,
    rows,
    fields,
    cellFor,
  };
}
type PriceState = ReturnType<typeof usePriceState>;
function priceSaver(state: PriceState) {
  const { toast, edit, setEdit, writesRef, refreshTimer, updateWrite, inputRef, canEdit, rows, fields } = state;
  const save = (next: PriceCell | null) => {
    if (!edit || !canEdit || !fields.includes(edit.field)) return;
    const raw = edit.value.trim();
    const amount = Number(raw);
    if (!validPrice(raw, amount)) {
      toast({
        title: baleproductsText("baleproducts.invalidPrice"),
        description: baleproductsText("baleproducts.enterNonNegative"),
        variant: "destructive",
      });
      inputRef.current?.focus();
      return;
    }
    const current = rows.find((p) => p.id === edit.id);
    if (!current) return;
    const cell = priceKey(edit.id, edit.field);
    const prior = writesRef.current[cell];
    if (prior?.status === "saving") {
      handleSavingCell(state, prior, amount, next);
      return;
    }
    if (priceValue(current, edit.field) === amount && !prior) {
      setEdit(next);
      return;
    }
    const value = amount.toFixed(2);

    if (refreshTimer.current) {
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
    }
    updateWrite(cell, { value, status: "saving" });
    // Move focus immediately. Only the same price cell is protected from overlapping writes.
    setEdit(next);

    void persistPrice(state, edit, current, cell, value);
  };

  return save;
}
export function useBaleProductPriceGrid(...args: Parameters<typeof usePriceState>) {
  const { t } = useModuleTranslation(baleproductsCatalog);
  const state = usePriceState(...args);
  const { edit, setEdit, writes, inputRef, tableRef, canEdit, rows, fields, cellFor } = state;
  const save = priceSaver(state);
  const onPriceKey = (event: KeyboardEvent<HTMLInputElement>, id: number, field: PriceField) => {
    if (event.nativeEvent.isComposing) return;
    if (!["Enter", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      setEdit(null);
      requestAnimationFrame(() =>
        tableRef.current?.querySelector<HTMLButtonElement>(`[data-testid="price-${id}-${field}"]`)?.focus()
      );
      return;
    }
    const { target, targetField } = nextPriceCell(rows, fields, id, field, event.key);
    if (target && targetField) void save(cellFor(target, targetField));
    else if (event.key === "Enter") void save(null);
  };

  const renderPrice = (product: FactoryBaleProduct, field: PriceField) => {
    const { label, write, display } = displayPrice(product, field, writes);
    if (!canEdit) return display;
    if (edit?.id === product.id && edit.field === field) {
      return (
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          aria-label={label}
          aria-busy={write?.status === "saving"}
          className="w-full min-w-20 rounded border border-primary bg-background px-1 py-0.5 text-end outline-none"
          value={edit.value}
          onChange={(event) => setEdit({ ...edit, value: event.target.value })}
          onKeyDown={(event) => onPriceKey(event, product.id, field)}
          data-testid={`input-price-${product.id}-${field}`}
        />
      );
    }
    return (
      <button
        type="button"
        aria-label={t("baleproducts.editLabel", { label })}
        title={
          write?.status === "failed"
            ? t("baleproducts.saveFailedClickRetry", { value: write.value })
            : t("baleproducts.clickEditEnterSaves")
        }
        aria-busy={write?.status === "saving"}
        className={`w-full min-w-16 cursor-text rounded px-1 py-0.5 text-end hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring ${write?.status === "failed" ? "text-destructive ring-1 ring-destructive" : write?.status === "saving" ? "opacity-70" : ""}`}
        onClick={() => {
          const next = cellFor(product, field);
          if (edit) void save(next);
          else setEdit(next);
        }}
        data-testid={`price-${product.id}-${field}`}
      >
        {display}
        {write?.status === "failed" ? " !" : ""}
      </button>
    );
  };

  return { renderPrice, tableRef };
}

function validPrice(raw: string, amount: number) {
  return !(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || !Number.isFinite(amount) || amount < 0);
}

function nextPriceCell(rows: FactoryBaleProduct[], fields: PriceField[], id: number, field: PriceField, key: string) {
  const row = rows.findIndex((p) => p.id === id);
  const col = fields.indexOf(field);
  const nextRow = row + (key === "ArrowUp" ? -1 : key === "Enter" || key === "ArrowDown" ? 1 : 0);
  const nextCol = col + (key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0);
  const target = rows[nextRow];
  const targetField = fields[nextCol];
  return { target, targetField };
}

function displayPrice(product: FactoryBaleProduct, field: PriceField, writes: Record<string, PriceWrite>) {
  const label = baleproductsText("baleproducts.for", {
    value:
      field === "productionPrice"
        ? baleproductsText("baleproducts.productionCost")
        : baleproductsText("baleproducts.sellingPrice2"),
    name: product.name,
  });
  const write = writes[priceKey(product.id, field)];
  const value = write?.status === "saving" ? write.value : product[field];
  const display = value && parseFloat(value) > 0 ? parseFloat(value).toLocaleString() : "—";
  return { label, write, display };
}

function priceRefresher({ writesRef, mounted, refreshTimer, companyId }: PriceState) {
  const scheduleRefresh = () => {
    if (Object.values(writesRef.current).some((write) => write.status === "saving")) return;
    const refresh = () => {
      refreshTimer.current = null;
      const refetchType = mounted.current ? "active" : "none";
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey(API.factory.baleProducts.path, companyId),
        refetchType,
      });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/location-inventory", companyId),
        refetchType,
      });
    };
    if (mounted.current) refreshTimer.current = setTimeout(refresh, 450);
    else refresh();
  };

  return scheduleRefresh;
}

function usePriceFocusAndRefresh({
  mounted,
  companyId,
  refreshTimer,
  inputRef,
  editKey,
}: {
  mounted: React.MutableRefObject<boolean>;
  companyId: number | undefined;
  refreshTimer: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  editKey: string | null;
}) {
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
        void queryClient.invalidateQueries({
          queryKey: companyQueryKey(API.factory.baleProducts.path, companyId),
          refetchType: "none",
        });
        void queryClient.invalidateQueries({
          queryKey: companyQueryKey("/api/factory/location-inventory", companyId),
          refetchType: "none",
        });
      }
    };
  }, [companyId, mounted, refreshTimer]);
  useLayoutEffect(() => {
    if (editKey) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editKey, inputRef]);
}

async function persistPrice(
  state: PriceState,
  edit: PriceCell,
  current: FactoryBaleProduct,
  cell: string,
  value: string
) {
  const { companyId, modeApiRequest, mounted, updateWrite, toast } = state;
  const { id, field } = edit;
  const key = companyQueryKey(API.factory.baleProducts.path, companyId);
  const scheduleRefresh = priceRefresher(state);
  try {
    const response = await modeApiRequest("PATCH", `/api/factory/bale-products/${id}`, { [field]: value });
    if (!response.ok) {
      const details = await response.json().catch(() => ({}));
      throw new Error(details.message || baleproductsText("baleproducts.priceUpdateFailed"));
    }
    const updated = await response.json();
    if (mounted.current) {
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      if (mounted.current) {
        queryClient.setQueryData<FactoryBaleProduct[]>(key, (products) =>
          products?.map((p) => (p.id === id ? { ...p, [field]: updated[field] ?? value } : p))
        );
      }
    }
    updateWrite(cell);
  } catch (error) {
    updateWrite(cell, { value, status: "failed" });
    toast({
      title: baleproductsText("baleproducts.priceNotSaved", { name: current.name }),
      description: baleproductsText("baleproducts.clickMarkedPrice", {
        value:
          field === "productionPrice"
            ? baleproductsText("baleproducts.productionCost")
            : baleproductsText("baleproducts.sellingPriceLabel"),
        value2: value,
        value3: error instanceof Error ? error.message : baleproductsText("baleproducts.pleaseRetry"),
      }),
      variant: "destructive",
    });
  } finally {
    scheduleRefresh();
  }
}

function handleSavingCell(
  { setEdit, toast, inputRef }: PriceState,
  prior: PriceWrite,
  amount: number,
  next: PriceCell | null
) {
  if (Number(prior.value) === amount) setEdit(next);
  else {
    toast({
      title: baleproductsText("baleproducts.priceStillSaving"),
      description: baleproductsText("baleproducts.retryCellWhenSave"),
    });
    inputRef.current?.focus();
  }
}
function priceValue(product: FactoryBaleProduct, field: PriceField) {
  return Number(product[field] || "0");
}
