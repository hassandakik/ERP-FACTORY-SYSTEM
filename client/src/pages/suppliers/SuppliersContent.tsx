// Extracted from ./Suppliers.tsx
import { avatarColor as avatarColorOf, initials as initialsOf } from "@/lib/avatars";
import { ErpRecordAction } from "@/erp-core";
import { BLUE_HEAD_CLASS } from "@/components/pageLook";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Edit, FileText } from "lucide-react";
import { type SupplierWithStats } from "./supplierDisplay";
import { isZeroBalance } from "./supplierDirectoryRows";
import { useSuppliersState } from "./useSuppliersState";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

type SuppliersContentProps = Pick<
  ReturnType<typeof useSuppliersState>,
  "formatAmount" | "handleSupplierClick" | "isProperties" | "navigate" | "recordChanges" | "sortedSuppliers"
> & {
  /** Everything we owe to all suppliers; each supplier's bar is its part of this. */
  totalWeOwe: number;
};

export function SuppliersContent(props: SuppliersContentProps) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <DataTable
      rows={props.sortedSuppliers}
      rowKey={({ id }) => id}
      rowProps={({ id }) => ({ "data-testid": `row-supplier-${id}` })}
      onRowClick={(supplier) => props.handleSupplierClick(supplier)}
      className={BLUE_HEAD_CLASS}
      wrapperClassName="rounded-2xl bg-card"
      aria-label={t("suppliers.suppliers")}
      columns={[
        { id: "name", header: t("suppliers.supplier"), cell: (supplier) => <SupplierNameCell supplier={supplier} /> },
        {
          id: "status",
          header: t("suppliers.status"),
          cell: ({ active }) => (
            <Badge variant={active ? "success" : "secondary"}>
              {active ? t("suppliers.active") : t("suppliers.inactive")}
            </Badge>
          ),
        },
        {
          id: "share",
          header: t("suppliers.shareOfWhatWeOwe"),
          cell: ({ balance }) => <ShareOfDebt balance={balance} total={props.totalWeOwe} />,
        },
        {
          id: "balance",
          header: t("suppliers.balance"),
          align: "end",
          cell: (supplier) => <SupplierBalance supplier={supplier} formatAmount={props.formatAmount} />,
        },
        {
          id: "actions",
          header: <span className="sr-only">{t("suppliers.actions")}</span>,
          phone: "actions",
          cell: (supplier) => <SupplierRowActions supplier={supplier} {...props} />,
        },
      ]}
    />
  );
}

function SupplierRowActions({
  supplier,
  isProperties,
  navigate,
  recordChanges,
}: Pick<SuppliersContentProps, "isProperties" | "navigate" | "recordChanges"> & { supplier: SupplierWithStats }) {
  const { t } = useModuleTranslation(suppliersCatalog);
  const supplierPath = `${isProperties ? "/properties" : ""}/suppliers/${supplier.id}`;
  return (
    <StopRowActivation className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon"
        onClick={() => navigate(`${supplierPath}/proformas`)}
        data-testid={`button-proformas-supplier-${supplier.id}`}
        title={t("suppliers.proformas")}
        aria-label={t("suppliers.proformas")}
      >
        <FileText className="h-4 w-4" />
      </Button>
      <ErpRecordAction
        variant="ghost"
        size="icon"
        onClick={() => {
          if (recordChanges.allowed) navigate(`${supplierPath}/edit`);
        }}
        permitted={recordChanges.allowed}
        deniedReason={recordChanges.reason}
        data-testid={`button-edit-supplier-${supplier.id}`}
        title={recordChanges.reason ?? t("suppliers.edit")}
        aria-label={recordChanges.reason ?? t("suppliers.editSupplier")}
      >
        <Edit className="h-4 w-4" />
      </ErpRecordAction>
    </StopRowActivation>
  );
}

/** Supplier name with its containers. */
function SupplierNameCell({ supplier }: { supplier: SupplierWithStats }) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className={`hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold sm:flex ${avatarColorOf(supplier.legalName)}`}
      >
        {initialsOf(supplier.legalName)}
      </span>
      <div className="min-w-0">
        <span className="text-sm font-semibold" data-testid={`button-supplier-name-${supplier.id}`}>
          {supplier.legalName}
        </span>
        {supplier.containerCount > 0 ? (
          <p className="mt-0.5 text-xs text-muted-foreground" data-testid={`text-containers-${supplier.id}`}>
            {tNode("suppliers.containers", {
              count: Number(supplier.containerCount),
              containerCount: supplier.containerCount,
            })}
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-muted-foreground">{t("suppliers.noContainers")}</p>
        )}
      </div>
    </div>
  );
}

function ShareOfDebt({ balance, total }: { balance: number; total: number }) {
  if (balance <= 0 || total <= 0 || isZeroBalance(balance)) return <span className="text-muted-foreground">—</span>;
  const share = Math.min(100, (balance / total) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-muted lg:w-40" aria-hidden="true">
        <div className="h-full rounded-full bg-destructive" style={{ width: `${share}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{share < 1 ? "<1" : share.toFixed(0)}%</span>
    </div>
  );
}

function SupplierBalance({
  supplier,
  formatAmount,
}: { supplier: SupplierWithStats } & Pick<SuppliersContentProps, "formatAmount">) {
  const { t } = useModuleTranslation(suppliersCatalog);
  if (isZeroBalance(supplier.balance)) {
    return (
      <span className="text-muted-foreground" data-testid={`text-balance-${supplier.id}`}>
        —
      </span>
    );
  }
  const weOwe = supplier.balance > 0;
  return (
    <div className="leading-tight">
      <span
        className={`text-sm font-semibold tabular-nums ${weOwe ? "text-destructive-soft-foreground" : "text-success-soft-foreground"}`}
        data-testid={`text-balance-${supplier.id}`}
      >
        {formatAmount(Math.abs(supplier.balance))}
        <span className="ms-1 text-[11px] opacity-70">{weOwe ? t("suppliers.cr") : t("suppliers.dr")}</span>
      </span>
      <p className="mt-0.5 text-xs text-muted-foreground">{weOwe ? t("suppliers.weOwe") : t("suppliers.owedToUs")}</p>
    </div>
  );
}
