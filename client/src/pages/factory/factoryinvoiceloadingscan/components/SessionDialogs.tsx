/**
 * The four dialogs of the invoice loading scan page.
 *
 * Two of them confirm something that changes the session's standing — closing
 * it, or cancelling it and releasing its bales — and two only look: at what a
 * past session holds, and at every bale reference behind one invoice line. All
 * four are given the rows to show and a callback for the button pressed, so
 * the page keeps the session state and the mutations and these read none of it.
 *
 * Extracted from FactoryInvoiceLoadingScan.tsx during the god-file split.
 */
import type { DataTableColumn } from "@/components/ui/data-table";
import { Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/page-state";
import { DataTable } from "@/components/ui/data-table";

import { StatusBadge } from "./StatusBadge";
import type { InvoiceBale, SessionSummary } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

export function CompleteSessionDialog({
  open,
  onOpenChange,
  sessionId,
  baleCount,
  isPending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: number | null;
  baleCount: number;
  isPending: boolean;
  onConfirm: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-loading.completeLoadingSession")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-loading.thisWillMarkSession", { count: Number(baleCount), sessionId, baleCount })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-complete-dialog">
            {t("factory-loading.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={isPending} data-testid="button-confirm-complete">
            {isPending ? t("factory-loading.completing") : t("factory-loading.completeSession")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function CancelSessionDialog({
  open,
  onOpenChange,
  sessionId,
  isPending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: number | null;
  isPending: boolean;
  onConfirm: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-loading.cancelThisLoadingSession")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-loading.sessionWillBeCancelled", { sessionId })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-cancel-dialog">
            {t("factory-loading.keepSession")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground"
            onClick={onConfirm}
            disabled={isPending}
            data-testid="button-confirm-cancel-session"
          >
            {isPending ? t("factory-loading.cancelling2") : t("factory-loading.cancelSession")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const REFERENCE_TO_WEIGHT_KG_COLUMNS: DataTableColumn<InvoiceBale>[] = [
  {
    id: "reference",
    header: <FactoryLoadingMessage k="factory-loading.reference" />,
    className: "font-mono text-sm",
    cell: (b) => b.baleReference,
  },
  {
    id: "article",
    header: <FactoryLoadingMessage k="factory-loading.article" />,
    className: "text-xs",
    cell: (b) => b.articleCode || "—",
  },
  {
    id: "product",
    header: <FactoryLoadingMessage k="factory-loading.product" />,
    className: "text-xs text-muted-foreground",
    cell: (b) => b.productName || "—",
  },
  {
    id: "weightKg",
    header: <FactoryLoadingMessage k="factory-loading.weightKg" />,
    numeric: true,
    className: "text-sm font-mono",
    cell: (b) => parseFloat(b.weightKg || "0").toFixed(3),
  },
];

export function SessionBalesDialog({
  sessionId,
  onClose,
  session,
  bales,
  removePending,
  onRemoveBale,
}: {
  sessionId: number | null;
  onClose: () => void;
  session: SessionSummary | undefined;
  bales: InvoiceBale[];
  removePending: boolean;
  onRemoveBale: (baleId: number) => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog
      open={sessionId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base flex flex-wrap items-center gap-2">
            {tNode("factory-loading.session", { sessionId })}
            {session && <StatusBadge status={session.status} />}
            {session?.truckNo && <span className="font-mono text-sm text-muted-foreground">{session.truckNo}</span>}
            {session?.driverName && <span className="text-sm text-muted-foreground">/ {session.driverName}</span>}
          </DialogTitle>
        </DialogHeader>
        {bales.length === 0 ? (
          <EmptyState title={t("factory-loading.noBalesFoundIn")} className="py-6" />
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              {tNode("factory-loading.balesClickTheTrash", { count: bales.length })}
            </p>
            <div className="table-responsive rounded-md border">
              <DataTable
                columns={[
                  ...REFERENCE_TO_WEIGHT_KG_COLUMNS,
                  {
                    id: "actions",
                    header: "",
                    label: t("factory-loading.actions"),
                    headerClassName: "w-8",
                    phone: "actions",
                    cell: (b) => (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={removePending}
                        onClick={() => onRemoveBale(b.baleId)}
                        data-testid={`button-delete-session-bale-${b.baleId}`}
                        title={t("factory-loading.removeBaleAndReturn")}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    ),
                  },
                ]}
                rows={[...bales].sort((a, b) => a.baleReference.localeCompare(b.baleReference))}
                rowKey={(b) => b.baleId}
                rowProps={(b) => ({ "data-testid": `row-view-session-bale-${b.baleId}` })}
              />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReferenceGrid({ title, bales, className }: { title: string; bales: InvoiceBale[]; className: string }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{title}</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {bales.map((b) => (
          <div key={b.baleId} className={className}>
            {b.baleReference}
          </div>
        ))}
      </div>
    </div>
  );
}

export function BaleReferencesDialog({
  line,
  onClose,
  bales,
}: {
  line: { code: string; name: string } | null;
  onClose: () => void;
  bales: InvoiceBale[];
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const sorted = [...bales].sort((a, b) => a.baleReference.localeCompare(b.baleReference));
  const loaded = sorted.filter((b) => b.loaded);
  const pending = sorted.filter((b) => !b.loaded);

  return (
    <Dialog
      open={line !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base">
            {line?.name}
            <span className="ms-2 font-mono text-sm text-muted-foreground">({line?.code})</span>
          </DialogTitle>
        </DialogHeader>
        {line &&
          (sorted.length === 0 ? (
            <EmptyState title={t("factory-loading.noBaleReferencesFound")} className="py-4" />
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                {tNode("factory-loading.total", { count: sorted.length })}{" "}
                <span className="text-success-soft-foreground">
                  {tNode("factory-loading.loaded2", { count: loaded.length })}
                </span>
                {pending.length > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <span className="text-warning-soft-foreground">
                      {tNode("factory-loading.pending", { count: pending.length })}
                    </span>
                  </>
                )}
              </p>
              {loaded.length > 0 && (
                <ReferenceGrid
                  title={t("factory-loading.loaded")}
                  bales={loaded}
                  className="rounded-md border bg-success-soft border-success-soft-border px-2.5 py-1.5 font-mono text-sm text-center text-success-soft-foreground"
                />
              )}
              {pending.length > 0 && (
                <ReferenceGrid
                  title={t("factory-loading.notYetLoaded")}
                  bales={pending}
                  className="rounded-md border bg-muted/30 px-2.5 py-1.5 font-mono text-sm text-center"
                />
              )}
            </div>
          ))}
      </DialogContent>
    </Dialog>
  );
}
