import type { Dispatch, SetStateAction } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { searchAny } from "@shared/searchNormalization";
import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Package } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { StatusBadge } from "@/components/StatusBadge";
import { formatUsd } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export interface DirectContainer {
  id: number;
  containerNumber: string;
  status: string;
  currencyCode: string;
  totalKg: string | null;
  ratePerKg: string | null;
  finalPayableAmount: string | null;
  arrivalDate: string | null;
  origin: string | null;
}

interface AssignContainersDialogProps {
  open: boolean;
  onClose: () => void;
  linkedSupplier: { id: number; name: string } | null;
  containers: DirectContainer[];
  onAssign: (containerIds: number[]) => void;
  isPending: boolean;
}

function fmtKg(v: string | null) {
  if (!v) return null;
  const n = parseFloat(v);
  return isNaN(n) ? null : `${formatNumber(n, { maximumFractionDigits: 0 })} kg`;
}

function fmtAmt(v: string | null, cc: string) {
  if (!v) return null;
  const n = parseFloat(v);
  if (isNaN(n)) return null;
  if (cc === "USD") return formatUsd(n, 2);
  return `${cc} ${formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function AssignContainersDialog({
  open,
  onClose,
  linkedSupplier,
  containers,
  onAssign,
  isPending,
}: AssignContainersDialogProps) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    if (!search.trim()) return containers;
    return containers.filter((c) => searchAny(search, c.containerNumber, c.origin, c.status));
  }, [containers, search]);

  const toggleAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((c) => c.id)));
    }
  };

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = () => {
    if (selected.size === 0) return;
    onAssign(Array.from(selected));
  };

  const handleClose = () => {
    setSelected(new Set());
    setSearch("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{tNode("factory-suppliers.assignContainers", { name: linkedSupplier?.name })}</DialogTitle>
          <p className="text-sm text-muted-foreground pt-1">{t("factory-suppliers.selectContainersCurrentlyHeld")}</p>
        </DialogHeader>

        {containers.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-10 text-muted-foreground">
            <Package className="h-10 w-10 mb-2 opacity-30" />
            <p className="text-sm">{t("factory-suppliers.noDirectContainersTo")}</p>
          </div>
        ) : (
          <>
            {/* Search + select-all */}
            <div className="flex items-center gap-2 py-2">
              <SearchContainersSection search={search} setSearch={setSearch} />
              <Button variant="ghost" size="sm" onClick={toggleAll} className="text-xs shrink-0">
                {selected.size === filtered.length && filtered.length > 0
                  ? t("factory-suppliers.deselectAll")
                  : t("factory-suppliers.selectAll")}
              </Button>
            </div>

            {/* Container list */}
            <div className="overflow-y-auto flex-1 -mx-1 px-1 divide-y border rounded-md">
              {filtered.map((c) => (
                <AssignableContainerRow key={c.id} container={c} selected={selected.has(c.id)} onToggle={toggle} />
              ))}
            </div>
          </>
        )}

        <DialogFooter className="pt-2">
          <Button variant="outline" onClick={handleClose} disabled={isPending}>
            {t("factory-suppliers.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={selected.size === 0 || isPending}>
            {isPending
              ? t("factory-suppliers.assigning")
              : t("factory-suppliers.assignContainers2", {
                  count: selected.size,
                  value: String(selected.size > 0 ? selected.size + " " : ""),
                })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SearchContainersSection({
  search,
  setSearch,
}: {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <SearchField
      placeholder={t("factory-suppliers.searchContainers")}
      value={search}
      onValueChange={setSearch}
      wrapperClassName="flex-1"
      className="h-8 text-sm"
    />
  );
}

function AssignableContainerRow({
  container: c,
  selected,
  onToggle,
}: {
  container: DirectContainer;
  selected: boolean;
  onToggle: (id: number) => void;
}) {
  const displayAmount = useDisplayUsdFormatter();
  return (
    <label className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-muted/40 transition-colors">
      <Checkbox checked={selected} onCheckedChange={() => onToggle(c.id)} className="mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono font-semibold text-sm">{c.containerNumber}</span>
          <StatusBadge status={c.status} label={c.status} showIcon={false} className="text-[11px]" />
          <span className="text-[11px] text-muted-foreground">{c.currencyCode}</span>
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
          {c.origin && <span>{c.origin}</span>}
          {fmtKg(c.totalKg) && <span>{fmtKg(c.totalKg)}</span>}
          {fmtAmt(c.finalPayableAmount, c.currencyCode) && (
            <span className="font-medium text-foreground">
              {c.currencyCode === "USD"
                ? displayAmount(c.finalPayableAmount, 2)
                : fmtAmt(c.finalPayableAmount, c.currencyCode)}
            </span>
          )}
          {c.arrivalDate && <span>{c.arrivalDate}</span>}
        </div>
      </div>
    </label>
  );
}
