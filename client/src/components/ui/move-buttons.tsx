import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

/**
 * Move up / Move down buttons: the touch alternative to an HTML5 drag-to-reorder list, which does
 * nothing on iOS and Android. Shown on phones and touch screens only by default, so desktop lists
 * keep their drag handles unchanged; pass `always` to show them everywhere.
 */
export function MoveButtons({
  label,
  onMoveUp,
  onMoveDown,
  disabled = false,
  always = false,
  className,
}: {
  /** Name of the item, read as "Move {label} up". */
  label: string;
  /** Omit, or pass undefined, when the item is already first. */
  onMoveUp?: () => void;
  /** Omit, or pass undefined, when the item is already last. */
  onMoveDown?: () => void;
  disabled?: boolean;
  always?: boolean;
  className?: string;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <span
      data-move-buttons="true"
      className={cn(
        "shrink-0 items-center gap-0.5",
        always ? "inline-flex" : "hidden max-sm:inline-flex pointer-coarse:inline-flex",
        className
      )}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-11 w-11"
        disabled={disabled || !onMoveUp}
        aria-label={t("panels.moveUp", { label: String(label) })}
        onClick={onMoveUp}
      >
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-11 w-11"
        disabled={disabled || !onMoveDown}
        aria-label={t("panels.moveDown", { label: String(label) })}
        onClick={onMoveDown}
      >
        <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </Button>
    </span>
  );
}

/** Returns a copy of `items` with the entry at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
