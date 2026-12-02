// Extracted from ./BaleProductsView1.tsx
import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useToast } from "@/hooks/use-toast";
import { getApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct } from "@shared/schema";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProductColorPills } from "./useBaleProductsView1State";
import type { useBaleProductsView1State } from "./useBaleProductsView1State";
import type { DesignColorOption } from "@/hooks/useLabelDesignColors";

type PriceField = "productionPrice" | "sellingPrice";
type PriceCell = { id: number; field: PriceField; value: string };

export function BaleProductsFlatTable(props: Parameters<typeof CompanyPriceTable>[0]) {
  const { selectedCompany } = useCompany();
  return <CompanyPriceTable key={selectedCompany?.id} {...props} />;
}

function CompanyPriceTable({
  activeProducts,
  selectedIds,
  toggleSelectAll,
  hideAvgRate,
  hideSellingPriceBP,
  mhd,
  toggleSelectId,
  designColors,
  colorUpdateMutation,
  canEditProducts,
  categoryMap,
  setEditingProduct,
}: {
  activeProducts: NonNullable<ReturnType<typeof useBaleProductsView1State>["activeProducts"]>;
  selectedIds: Set<number>;
  toggleSelectAll: ReturnType<typeof useBaleProductsView1State>["toggleSelectAll"];
  hideAvgRate: boolean;
  hideSellingPriceBP: boolean;
  mhd: ReturnType<typeof useBaleProductsView1State>["mhd"];
  toggleSelectId: (id: number) => void;
  designColors: DesignColorOption[];
  colorUpdateMutation: ReturnType<typeof useBaleProductsView1State>["colorUpdateMutation"];
  canEditProducts: boolean;
  categoryMap: Map<number, string>;
  setEditingProduct: ReturnType<typeof useBaleProductsView1State>["setEditingProduct"];
}) {
  const { selectedCompany } = useCompany();
  const modeApiRequest = getApiRequest(useAppMode());
  const { toast } = useToast();
  const rows = mhd.sortRows(activeProducts, (product) => product.articleCode);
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
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (editKey) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editKey]);
  useEffect(() => {
    if (edit && (!canEdit || !fields.includes(edit.field) || !rows.some((p) => p.id === edit.id))) {
      setEdit(null);
    }
  }, [edit, canEdit, hideAvgRate, hideSellingPriceBP, activeProducts]);

  const cellFor = (product: FactoryBaleProduct, field: PriceField): PriceCell => ({
    id: product.id, field, value: product[field] || "0",
  });

  const save = async (next: PriceCell | null) => {
    if (!edit || !canEdit || lock.current || !fields.includes(edit.field)) return;
    const raw = edit.value.trim();
    const amount = Number(raw);
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw) || !Number.isFinite(amount) || amount < 0) {
      toast({ title: "Invalid price", description: "Enter a non-negative price with up to two decimals.", variant: "destructive" });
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
        products?.map((p) => p.id === edit.id ? { ...p, [edit.field]: updated[edit.field] ?? amount.toFixed(2) } : p)
      );
      setEdit(next);
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: companyQueryKey("/api/factory/location-inventory", selectedCompany?.id),
      });
    } catch (error) {
      if (!mounted.current) return;
      toast({ title: "Price update failed", description: error instanceof Error ? error.message : "Please retry.", variant: "destructive" });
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
      requestAnimationFrame(() => tableRef.current?.querySelector<HTMLButtonElement>(`[data-testid="price-${id}-${field}"]`)?.focus());
      return;
    }
    const row = rows.findIndex((p) => p.id === id);
    const col = fields.indexOf(field);
    const nextRow = row + (event.key === "ArrowUp" ? -1 : event.key === "Enter" || event.key === "ArrowDown" ? 1 : 0);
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
      return <input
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
      />;
    }
    return <button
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
    >{display}</button>;
  };

  return (
    <Table
      ref={tableRef}
      mobileLayout="cards"
      wrapperClassName="rounded-none border-x-0 border-b-0 border-t-0 shadow-inner shadow-slate-200/20 dark:shadow-blue-400/5"
      className="[&_tbody_tr:hover]:bg-blue-50/70 dark:[&_tbody_tr:hover]:bg-blue-500/10 [&_td]:border-slate-200/70 dark:[&_td]:border-blue-200/10 [&_th]:border-slate-200/80 dark:[&_th]:border-blue-200/10"
    >
      <TableHeader className="sticky top-0 z-30 bg-slate-100 dark:bg-[#1b2c4d]">
        <TableRow className="border-b border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-100 dark:border-blue-300/20 dark:bg-[#1b2c4d] dark:text-blue-100 dark:hover:bg-[#1b2c4d]">
          <TableHead className="w-8">
            <Checkbox
              checked={activeProducts.length > 0 && activeProducts.every((p) => selectedIds.has(p.id))}
              onCheckedChange={() => toggleSelectAll(activeProducts)}
              aria-label="Select all"
              data-testid="checkbox-select-all"
            />
          </TableHead>
          <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Article Code
          </TableHead>
          <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Name</TableHead>
          <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Arabic Name
          </TableHead>
          <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Category
          </TableHead>
          <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Wt/Bale (kg)
          </TableHead>
          {!hideAvgRate && (
            <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Prod. Price
            </TableHead>
          )}
          {!hideSellingPriceBP && (
            <TableHead className="text-right text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Sell Price
            </TableHead>
          )}
          <TableHead className="w-[60px]"></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((product) => (
            <TableRow
              key={product.id}
              data-testid={`row-product-${product.id}`}
              className={selectedIds.has(product.id) ? "bg-blue-50/80 dark:bg-blue-500/15" : ""}
            >
              <TableCell onClick={(e) => e.stopPropagation()}>
                <Checkbox
                  checked={selectedIds.has(product.id)}
                  onCheckedChange={() => toggleSelectId(product.id)}
                  data-testid={`checkbox-product-${product.id}`}
                />
              </TableCell>
              <TableCell className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {product.articleCode || "-"}
              </TableCell>
              <TableCell className="font-medium">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span>{mhd.nameFor(product.articleCode, product.name)}</span>
                  <ProductColorPills
                    product={product}
                    designColors={designColors}
                    colorUpdateMutation={colorUpdateMutation}
                    canEdit={canEditProducts}
                  />
                </div>
              </TableCell>
              <TableCell className="text-right font-medium text-slate-700 dark:text-slate-200" dir="rtl" lang="ar">
                {product.nameAr || "—"}
              </TableCell>
              <TableCell>
                <span className="inline-flex max-w-48 items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200">
                  {product.categoryId ? categoryMap.get(product.categoryId) || "Uncategorized" : "Uncategorized"}
                </span>
              </TableCell>
              <TableCell className="text-right font-mono font-semibold text-slate-800 dark:text-slate-100">
                {product.weightPerBaleKg || "-"}
              </TableCell>
              {!hideAvgRate && (
                <TableCell className="text-right font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {renderPrice(product, "productionPrice")}
                </TableCell>
              )}
              {!hideSellingPriceBP && (
                <TableCell className="text-right font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {renderPrice(product, "sellingPrice")}
                </TableCell>
              )}
              <TableCell>
                {canEditProducts && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setEditingProduct(product)}
                    data-testid={`button-edit-product-${product.id}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
      </TableBody>
    </Table>
  );
}
