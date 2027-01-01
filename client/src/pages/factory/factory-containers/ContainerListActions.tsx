// Buttons of one container in the containers list (./ContainerListTable.tsx).
import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { ArrowDown, PlusCircle, RotateCcw, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { factoryContainersText, FactoryContainersMessage } from "@/i18n/catalog/factory-containers";
import type { Container, ContainerTableProps } from "./ContainerListTable";

type RecordRights = Pick<ContainerTableProps, "recordChanges" | "recordChangeReason">;

export function ContainerActions({
  c,
  recordChanges,
  recordChangeReason,
  onPostOffload,
  onReverseOffload,
  onEdit,
  onDelete,
}: RecordRights &
  Pick<ContainerTableProps, "onPostOffload" | "onReverseOffload" | "onEdit" | "onDelete"> & { c: Container }) {
  const [, navigate] = useLocation();
  const t = factoryContainersText;
  const rights = { recordChanges, recordChangeReason };
  const offloaded = c.status === "OFFLOADED" || c.status === "PARTIALLY_RECEIVED";
  return (
    <div className="flex items-center gap-1">
      {!offloaded && (
        <ActionButton
          {...rights}
          label={t("factory-containers.offloadToProduction")}
          hint={<FactoryContainersMessage k="factory-containers.offloadToProduction" />}
          onClick={() => navigate("/factory/raw-stock")}
          testId={`button-offload-container-${c.id}`}
        >
          <ArrowDown className="h-4 w-4" />
        </ActionButton>
      )}
      {offloaded && (
        <>
          <ActionButton
            {...rights}
            label={t("factory-containers.addPostOffloadCharges")}
            hint={<FactoryContainersMessage k="factory-containers.addPostOffloadCharges" />}
            onClick={() => onPostOffload(c)}
            testId={`button-post-offload-charges-${c.id}`}
          >
            <PlusCircle className="h-4 w-4 text-brand-soft-foreground" />
          </ActionButton>
          <ActionButton
            {...rights}
            label={t("factory-containers.reverseOffload")}
            hint={<FactoryContainersMessage k="factory-containers.reverseOffload" />}
            onClick={() => onReverseOffload(c)}
            testId={`button-reverse-offload-${c.id}`}
          >
            <RotateCcw className="h-4 w-4 text-warning-soft-foreground" />
          </ActionButton>
        </>
      )}
      <ActionButton
        {...rights}
        label={t("factory-containers.editContainer2")}
        onClick={() => onEdit(c)}
        testId={`button-edit-container-${c.id}`}
      >
        <Pencil className="h-4 w-4" />
      </ActionButton>
      <ActionButton
        {...rights}
        label={t("factory-containers.deleteContainer")}
        onClick={() => onDelete(c.id)}
        testId={`button-delete-container-${c.id}`}
      >
        <Trash2 className="h-4 w-4 text-destructive" />
      </ActionButton>
    </div>
  );
}

/** An icon button that says why it is switched off; with a hint it also explains itself on hover. */
function ActionButton({
  recordChanges,
  recordChangeReason,
  label,
  hint,
  onClick,
  testId,
  children,
}: RecordRights & { label: string; hint?: ReactNode; onClick: () => void; testId: string; children: ReactNode }) {
  const button = (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      disabled={!recordChanges.allowed}
      title={recordChangeReason}
      aria-label={recordChanges.reason ?? label}
      data-testid={testId}
    >
      {children}
    </Button>
  );
  if (!hint) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}
