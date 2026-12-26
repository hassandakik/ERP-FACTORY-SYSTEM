/** One tickable line of the ETA filter: all, no ETA, a year, a month or a day. */
import { ChevronDown, ChevronRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { activationProps } from "@/lib/keyboardActivation";
import { gitContainersText } from "@/i18n/catalog/git-containers";

export function EtaDateRow({
  checked,
  label,
  onClick,
  depth = 0,
  expandable = false,
  expanded = false,
  onToggleExpand,
}: {
  checked: boolean | "indeterminate";
  label: string;
  onClick: () => void;
  depth?: number;
  expandable?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  return (
    <div
      className="flex items-center gap-1.5 py-[5px] rounded-xs cursor-pointer hover:bg-muted/60 select-none text-xs"
      style={{ paddingLeft: `${6 + depth * 14}px`, paddingRight: "6px" }}
      {...activationProps(onClick, { role: null })}
    >
      {/* Expand/collapse chevron */}
      {expandable ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={gitContainersText(expanded ? "git-containers.collapseRow" : "git-containers.expandRow", {
            label,
          })}
          className="shrink-0 text-muted-foreground hover:text-foreground"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand?.();
          }}
        >
          {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />}
        </button>
      ) : (
        <span className="w-3 shrink-0" />
      )}

      <Checkbox
        aria-label={label}
        checked={checked}
        className="h-3.5 w-3.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
        onCheckedChange={onClick}
      />
      <span className="truncate leading-none">{label}</span>
    </div>
  );
}
