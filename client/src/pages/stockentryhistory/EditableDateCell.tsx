import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
interface EditableDateCellProps {
  entry: { canEditDate?: boolean; stockEntryDate: string };
  editKey: string;
  editingDateKey: string | null;
  setEditingDateKey: (key: string | null) => void;
  formatDisplayDate: (date: string) => string;
  onSave: (newDate: string) => void;
}

export function StockEntryHistoryEditableDateCell({
  entry: { canEditDate, stockEntryDate: dateStr },
  editKey,
  editingDateKey,
  setEditingDateKey,
  formatDisplayDate,
  onSave,
}: EditableDateCellProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  if (canEditDate === false) return <span>{dateStr ? formatDisplayDate(dateStr) : "—"}</span>;
  const isEditing = editingDateKey === editKey;
  if (isEditing) {
    return (
      <input
        autoFocus
        type="date"
        aria-label={t("stock-items.date")}
        defaultValue={dateStr}
        className="border rounded-sm px-1 py-0.5 text-xs w-32"
        onBlur={(event) => {
          const value = event.target.value;
          if (value && value !== dateStr) onSave(value);
          else setEditingDateKey(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setEditingDateKey(null);
          if (event.key === "Enter") {
            const value = (event.target as HTMLInputElement).value;
            if (value && value !== dateStr) onSave(value);
            else setEditingDateKey(null);
          }
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className="cursor-pointer hover:underline hover:text-primary text-start"
      title={t("stock-items.clickToEditDate")}
      onClick={() => setEditingDateKey(editKey)}
    >
      {dateStr ? formatDisplayDate(dateStr) : "—"}
    </button>
  );
}
