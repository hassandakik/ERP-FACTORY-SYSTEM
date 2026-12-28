// Extracted from ./FactoryWorkerBonusesTab.tsx
import type { BonusRecord } from "@/pages/factory/workers-hub/useFactoryWorkerBonusesTabState";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatFixed } from "@/lib/format";
import { Trash2, Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";

import { today, useFactoryWorkerBonusesTabState } from "./useFactoryWorkerBonusesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, FactoryStaffMessage, factoryStaffText } from "@/i18n/catalog/factory-staff";
import { sumRows } from "@/lib/sumRows";

const WORKER_TO_NOTES_COLUMNS: DataTableColumn<BonusRecord>[] = [
  {
    id: "worker",
    header: <FactoryStaffMessage k="factory-staff.worker" />,
    className: "font-medium",
    cell: (b) => b.workerName,
  },
  {
    id: "date",
    header: <FactoryStaffMessage k="factory-staff.date2" />,
    className: "text-sm",
    cell: (b) => b.bonusDate,
  },
  {
    id: "amount",
    header: <FactoryStaffMessage k="factory-staff.amount" />,
    numeric: true,
    className: "font-mono",
    cell: (b) => formatFixed(b.amount),
    total: (rows) => formatFixed(sumRows(rows, (b) => b.amount)),
  },
  {
    id: "status",
    header: <FactoryStaffMessage k="factory-staff.status" />,
    cell: (b) => (
      <Badge variant={b.status === "paid" ? "outline" : "secondary"}>
        {b.status === "paid" ? (
          <FactoryStaffMessage k="factory-staff.paid" />
        ) : b.status === "reversed" ? (
          <FactoryStaffMessage k="factory-staff.reversed" />
        ) : (
          <FactoryStaffMessage k="factory-staff.pending" />
        )}
      </Badge>
    ),
  },
  {
    id: "notes",
    header: <FactoryStaffMessage k="factory-staff.notes" />,
    className: "text-sm text-muted-foreground max-w-32 truncate",
    cell: (b) => (
      <>
        {b.notes || "—"}
        {b.voucherId ? ` ${factoryStaffText("factory-staff.voucher", { voucherId: String(b.voucherId) })}` : ""}
      </>
    ),
  },
];

export function FactoryWorkerBonusesTabContent({
  bonuses,
  recordChanges,
  setDeleteConfirm,
  setPayForm,
  setPayOpen,
}: Pick<
  ReturnType<typeof useFactoryWorkerBonusesTabState>,
  "bonuses" | "recordChanges" | "setDeleteConfirm" | "setPayForm" | "setPayOpen"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <>
      <div className="hidden sm:block rounded-md border">
        <DataTable
          columns={[
            ...WORKER_TO_NOTES_COLUMNS,
            {
              id: "actions",
              header: "",
              label: t("factory-staff.actions"),
              phone: "actions",
              cell: (b) => {
                return (
                  recordChanges.allowed && (
                    <div className="flex gap-1 justify-end">
                      {b.status === "pending" && (!b.source || b.source === "worker") && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPayOpen(b);
                            setPayForm({ cashAccountId: "", paidDate: today() });
                          }}
                          data-testid={`button-pay-bonus-${b.id}`}
                        >
                          <Banknote className="h-3 w-3 me-1" /> {t("factory-staff.pay")}
                        </Button>
                      )}
                      {(!b.source || b.source === "worker") && (
                        <Button
                          aria-label={t("factory-staff.delete")}
                          size="icon"
                          variant="ghost"
                          onClick={() => setDeleteConfirm(b)}
                          data-testid={`button-delete-worker-bonus-${b.id}`}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  )
                );
              },
            },
          ]}
          rows={bonuses}
          rowKey={(b) => `${b.source ?? "worker"}-${b.id}`}
          rowProps={(b) => ({ "data-testid": `row-worker-bonus-${b.source ?? "worker"}-${b.id}` })}
        />
      </div>

      <div className="sm:hidden space-y-2">
        {bonuses.map((b) => (
          <Card
            key={`${b.source ?? "worker"}-${b.id}`}
            data-testid={`card-worker-bonus-${b.source ?? "worker"}-${b.id}`}
          >
            <CardContent className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-sm">{b.workerName}</p>
                  <p className="text-xs text-muted-foreground">{b.bonusDate}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-sm font-medium">{formatFixed(b.amount)}</span>
                  <PaidSection b={b} />
                </div>
              </div>
              {b.notes && <p className="text-xs text-muted-foreground">{b.notes}</p>}
              {recordChanges.allowed && (
                <div className="flex gap-2 pt-1">
                  {b.status === "pending" && (!b.source || b.source === "worker") && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => {
                        setPayOpen(b);
                        setPayForm({ cashAccountId: "", paidDate: today() });
                      }}
                    >
                      <Banknote className="h-3 w-3 me-1" /> {t("factory-staff.markPaid")}
                    </Button>
                  )}
                  {(!b.source || b.source === "worker") && (
                    <Button
                      aria-label={t("factory-staff.delete")}
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteConfirm(b)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

function PaidSection({ b }: { b: BonusRecord }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Badge variant={b.status === "paid" ? "outline" : "secondary"}>
      {b.status === "paid"
        ? t("factory-staff.paid")
        : b.status === "reversed"
          ? t("factory-staff.reversed")
          : t("factory-staff.pending")}
    </Badge>
  );
}
