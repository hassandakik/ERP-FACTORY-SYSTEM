import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StockEntryWorker } from "./derived";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

interface Props {
  workers: StockEntryWorker[];
  workerId: number | null;
  workerName: string | null;
  placeholder: string;
  label: string;
  testId: string;
  className: string;
  onAssign: (workerId: number) => void;
}

export function HistoryWorkerPicker({
  workers,
  workerId,
  workerName,
  placeholder,
  label,
  testId,
  className,
  onAssign,
}: Props) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const displayName = workerName || placeholder;
  function close() {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
  }
  if (!open) {
    return (
      <button
        type="button"
        ref={button}
        aria-label={label}
        aria-haspopup="listbox"
        data-testid={testId}
        className={`inline-flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-start focus-visible:ring-2 focus-visible:ring-ring ${className}`}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{displayName}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
      </button>
    );
  }
  const active = workers.filter((worker) => worker.active);
  return (
    <Select
      open
      value={workerId != null ? String(workerId) : ""}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) close();
      }}
      onValueChange={(value) => {
        const nextWorker = Number(value);
        if (Number.isInteger(nextWorker) && nextWorker > 0 && nextWorker !== workerId) onAssign(nextWorker);
        close();
      }}
    >
      <SelectTrigger className={className} aria-label={label} data-testid={testId}>
        <SelectValue placeholder={displayName} />
      </SelectTrigger>
      <SelectContent>
        {workerId != null && !active.some((worker) => worker.id === workerId) && (
          <SelectItem value={String(workerId)} disabled>
            {workerName || t("stock-items.inactiveWorker")}
          </SelectItem>
        )}
        {active.map((worker) => (
          <SelectItem key={worker.id} value={String(worker.id)}>
            {worker.fullName || worker.full_name || worker.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
