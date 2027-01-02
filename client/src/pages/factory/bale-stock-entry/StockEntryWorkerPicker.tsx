import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import type { CartItem, WorkerOption } from "./StockEntryCartTable";
import { workerTriggerProps } from "./stockEntryA11y";

export type WorkerSelection = number | null | { pending: boolean };
export function StockEntryWorkerPicker({
  item,
  workers,
  onSelect,
  mobile = false,
}: {
  item: CartItem;
  workers: WorkerOption[];
  onSelect: (productId: number, workerId: WorkerSelection) => void;
  mobile?: boolean;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Select
      value={item.finalizedBy ? String(item.finalizedBy) : "none"}
      onValueChange={(value) => onSelect(item.productId, value === "none" ? null : Number(value))}
    >
      <SelectTrigger
        className={mobile ? "min-h-11 w-full text-sm" : "h-7 py-0 text-xs"}
        {...workerTriggerProps(item)}
        data-testid={`select-worker-${item.productId}${mobile ? "-mobile" : ""}`}
      >
        <SelectValue placeholder={t("factory-production.selectWorker")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">{t("factory-production.unassigned")}</SelectItem>
        {workers.map((worker) => (
          <SelectItem key={worker.id} value={String(worker.id)}>
            {worker.fullName || worker.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function StockEntryPendingPicker({
  item,
  onSelect,
  mobile = false,
}: {
  item: CartItem;
  onSelect: (productId: number, selection: WorkerSelection) => void;
  mobile?: boolean;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Select
      value={item.pending ? "pending" : "ready"}
      onValueChange={(value) => onSelect(item.productId, { pending: value === "pending" })}
    >
      <SelectTrigger
        className={mobile ? "min-h-11 w-full text-sm" : "h-7 min-w-28 py-0 text-xs"}
        aria-label={t("factory-production.status")}
        data-testid={`select-pending-${item.productId}${mobile ? "-mobile" : ""}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="ready">{t("factory-production.notPending")}</SelectItem>
        <SelectItem value="pending">{t("factory-production.pending")}</SelectItem>
      </SelectContent>
    </Select>
  );
}
