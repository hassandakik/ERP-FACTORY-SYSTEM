import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct } from "@shared/schema";

type PriceField = "productionPrice" | "sellingPrice";
type PriceCell = { id: number; field: PriceField; value: string };

export function useBaleProductPriceGrid(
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
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const editKey = edit ? `${edit.id}:${edit.field}` : null;
  const canEdit = canEditProducts && Boolean(selectedCompany?.id);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (editKey) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editKey]);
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
    value: product[field] || "0",
  });

  const save = async (next: PriceCell | null) => {
    if (!edit || !canEdit || lock.current || !fields.includes(edit.field)) return;
    const raw = edit.value.trim();
    const amount = Number(raw);
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || !Number.isFinite(amount) || amount < 0) {
      toast({
        title: "Invalid price",
        description: "Enter a non-negative price with up to two decimals.",
        variant: "destructive",
      });
      inputRef.current?.focus();
      return;
    }
    const current = rows.find((p) => p.id === edit.id);
    if (!current) return;
    if (Number(current[edit.field] || "0") === amount) {
      setEdit(next);
      return;
    }
    const key = companyQueryKey("/api/factory/bale-products", selectedCompany?.id);
    lock.current = true;
    setSaving(true);
    try {
      const response = await modeApiRequest("PATCH", `/api/factory/bale-products/${edit.id}`, {
        [edit.field]: amount.toFixed(2),
      });
      if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.message || "Price update failed");
      }
      const updated = await response.json();
      if (!mounted.current) return;
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      if (!mounted.current) return;
      queryClient.setQueryData<FactoryBaleProduct[]>(key, (products) =>
        products?.map((p) =>
          p.id === edit.id ? { ...p, [edit.field]: updated[edit.field] ?? amount.toFixed(2) } : p
        )
      );
      setEdit(next);
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/location-inventory", selectedCompany?.id),
      });
    } catch (error) {
      if (!mounted.current) return;
      toast({
        title: "Price update failed",
        description: error instanceof Error ? error.message : "Please retry.",
        variant: "destructive",
      });
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  const onPriceKey = (event: KeyboardEvent<HTMLInputElement>, id: number, field: PriceField) => {
    if (event.nativeEvent.isComposing) return;
    if (!["Enter", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (lock.current) return;
    if (event.key === "Escape") {
      setEdit(null);
      requestAnimationFrame(() =>
        tableRef.current?.querySelector<HTMLButtonElement>(`[data-testid="price-${id}-${field}"]`)?.focus()
      );
      return;
    }
    const row = rows.findIndex((p) => p.id === id);
    const col = fields.indexOf(field);
    const nextRow =
      row + (event.key === "ArrowUp" ? -1 : event.key === "Enter" || event.key === "ArrowDown" ? 1 : 0);
    const nextCol = col + (event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0);
    const target = rows[nextRow];
    const targetField = fields[nextCol];
    if (target && targetField) void save(cellFor(target, targetField));
    else if (event.key === "Enter") void save(null);
  };

  const renderPrice = (product: FactoryBaleProduct, field: PriceField) => {
    const label = `${field === "productionPrice" ? "Production cost" : "Selling price"} for ${product.name}`;
    const value = product[field];
    const display = value && parseFloat(value) > 0 ? parseFloat(value).toLocaleString() : "—";
    if (!canEdit) return display;
    if (edit?.id === product.id && edit.field === field) {
      return (
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          aria-label={label}
          aria-busy={saving}
          readOnly={saving}
          className="w-full min-w-20 rounded border border-primary bg-background px-1 py-0.5 text-right outline-none"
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
        aria-label={`Edit ${label}`}
        title="Click to edit; Enter saves and moves down; arrow keys navigate; Escape cancels"
        disabled={saving}
        className="w-full min-w-16 cursor-text rounded px-1 py-0.5 text-right hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => {
          if (lock.current) return;
          const next = cellFor(product, field);
          if (edit) void save(next);
          else setEdit(next);
        }}
        data-testid={`price-${product.id}-${field}`}
      >
        {display}
      </button>
    );
  };

  return { renderPrice, tableRef };
}
