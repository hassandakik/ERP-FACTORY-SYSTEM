import type { ReactNode, RefObject } from "react";
import { GripVertical, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MoveButtons } from "@/components/ui/move-buttons";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";

export interface DashboardAccountListProps {
  /** The kind of list, as its rows and buttons are named in tests. */
  kind: "cash" | "payable";
  title: string;
  dot: string;
  total: string;
  totalTestId: string;
  /** The Add button and its dialog. */
  picker: ReactNode;
  failed: boolean;
  rows: { id: number; name: string; amount: string }[];
  amountTestId: string;
  dragRef: RefObject<number | null>;
  onDrop: (targetId: number) => void;
  onRemove: (id: number) => void;
  isViewer: boolean;
}

/** Accounts pinned to the dashboard, with their total on top. Rows are dragged, or moved with buttons on touch. */
export function DashboardAccountList(props: DashboardAccountListProps) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <div className="min-w-0 p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className={cn("h-2 w-2 rounded-full", props.dot)} aria-hidden="true" />
            {props.title}
          </h3>
          <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums" data-testid={props.totalTestId}>
            {props.total}
          </p>
        </div>
        {props.picker}
      </div>
      <div className="mt-4">
        {props.failed ? (
          <p className="py-4 text-center text-sm text-destructive">{t("dashboard.errorLoadingAccounts")}</p>
        ) : props.rows.length === 0 ? (
          <EmptyState title={t("dashboard.noAccountsAddedYet")} className="min-h-0 py-6" />
        ) : (
          <div className="divide-y divide-border/60">
            {props.rows.map((row, index) => (
              <AccountRow key={row.id} list={props} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AccountRow({ list, index }: { list: DashboardAccountListProps; index: number }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { kind, rows, isViewer, dragRef } = list;
  const row = rows[index];
  const moveTo = (target: { id: number } | undefined) =>
    target &&
    (() => {
      dragRef.current = row.id;
      list.onDrop(target.id);
    });
  return (
    <div
      draggable={!isViewer}
      onDragStart={() => {
        if (!isViewer) dragRef.current = row.id;
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={() => !isViewer && list.onDrop(row.id)}
      className={cn("group flex min-h-11 items-center gap-2 py-1", !isViewer && "cursor-grab active:cursor-grabbing")}
      data-testid={`${kind}-account-row-${row.id}`}
    >
      <span className="min-w-0 flex-1 truncate text-sm">{row.name}</span>
      {!isViewer && (
        <>
          <MoveButtons label={row.name} onMoveUp={moveTo(rows[index - 1])} onMoveDown={moveTo(rows[index + 1])} />
          <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100 touch:opacity-100 max-sm:hidden pointer-coarse:hidden" />
        </>
      )}
      <Button
        aria-label={t("dashboard.remove")}
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0 text-muted-foreground transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100 md:opacity-0"
        onClick={() => !isViewer && list.onRemove(row.id)}
        disabled={isViewer}
        data-testid={`button-remove-${kind}-account-${row.id}`}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
      <span className="shrink-0 text-sm font-medium tabular-nums" data-testid={`${list.amountTestId}-${row.id}`}>
        {row.amount}
      </span>
    </div>
  );
}
