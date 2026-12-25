import { ArrowDownUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

const SORT_LABELS = {
  number: ["Smallest first", "Largest first"],
  date: ["Oldest first", "Newest first"],
  text: ["A to Z", "Z to A"],
} as const;

/** Ascending / descending toggles, labelled for the column's kind, and Clear sort. */
export function SortControls({
  label,
  kind,
  sort,
  onSort,
}: {
  label: string;
  kind?: string;
  sort?: "asc" | "desc";
  onSort: (direction?: "asc" | "desc") => void;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  const [ascending, descending] = SORT_LABELS[kind === "number" || kind === "date" ? kind : "text"];
  return (
    <>
      <ToggleGroup aria-label={t("panels.sort", { label: String(label) })}>
        <ToggleGroupItem pressed={sort === "asc"} onClick={() => onSort("asc")}>
          <ArrowDownUp size={14} aria-hidden="true" /> {ascending}
        </ToggleGroupItem>
        <ToggleGroupItem pressed={sort === "desc"} onClick={() => onSort("desc")}>
          {descending}
        </ToggleGroupItem>
      </ToggleGroup>
      {sort && (
        <Button type="button" size="sm" variant="ghost" onClick={() => onSort()}>
          {t("panels.clearSort")}
        </Button>
      )}
    </>
  );
}
