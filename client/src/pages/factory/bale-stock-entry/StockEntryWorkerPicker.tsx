import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import type { CartItem, WorkerOption } from "./StockEntryCartTable";
import { workerTriggerProps } from "./stockEntryA11y";

export type WorkerSelection = number | null | "pending";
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
      value={item.pending ? "pending" : item.finalizedBy ? String(item.finalizedBy) : "none"}
      onValueChange={(value) =>
        onSelect(item.productId, value === "pending" ? "pending" : value === "none" ? null : Number(value))
      }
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
        <SelectItem value="pending">{t("factory-production.pending")}</SelectItem>
        {workers.map((worker) => (
          <SelectItem key={worker.id} value={String(worker.id)}>
            {worker.fullName || worker.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
