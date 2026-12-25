import type { DragEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export interface InlineOrderActions {
  canArrange: boolean;
  arranging: boolean;
  isSaving: boolean;
  swap: (key: string, targetKey: string) => void;
  move: (key: string, targetKey: string) => void;
}

export function InlineOrderButtons({
  label,
  nodeKey,
  siblingKeys,
  actions,
}: {
  label: string;
  nodeKey: string | null;
  siblingKeys: string[];
  actions?: InlineOrderActions;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  if (!nodeKey || !actions?.arranging || !actions.canArrange) return null;
  const index = siblingKeys.indexOf(nodeKey);
  if (index < 0) return null;
  return (
    <StopRowActivation className="inline-flex items-center shrink-0" as="span">
      <GripVertical className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        disabled={actions.isSaving || index === 0}
        aria-label={t("accounts.moveUpLabel", { label: String(label) })}
        onClick={() => actions.swap(nodeKey, siblingKeys[index - 1])}
      >
        <ArrowUp className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-7 w-7"
        disabled={actions.isSaving || index === siblingKeys.length - 1}
        aria-label={t("accounts.moveDownLabel", { label: String(label) })}
        onClick={() => actions.swap(nodeKey, siblingKeys[index + 1])}
      >
        <ArrowDown className="h-3.5 w-3.5" />
      </Button>
    </StopRowActivation>
  );
}

/** Native drag/drop without changing a ledger account's accounting parent. */
export function inlineDrag(nodeKey: string | null, actions?: InlineOrderActions) {
  const enabled = !!nodeKey && !!actions?.canArrange && !!actions?.arranging;
  return {
    draggable: enabled,
    onDragStart: (event: DragEvent) => {
      if (!enabled || !nodeKey) return;
      event.dataTransfer.setData("text/plain", nodeKey);
      event.dataTransfer.effectAllowed = "move";
      event.stopPropagation();
    },
    onDragOver: (event: DragEvent) => {
      if (enabled) event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      if (!enabled || !nodeKey) return;
      event.preventDefault();
      event.stopPropagation();
      const from = event.dataTransfer.getData("text/plain");
      if (from && from !== nodeKey) actions?.move(from, nodeKey);
    },
  };
}
