// Rows and columns of ./PropertyRentalUnitsTable.tsx.
import type { ReactNode } from "react";
import { formatDate } from "@/lib/format";
import { ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DataTableColumn } from "@/components/ui/data-table";
import { NoteCell } from "./property-rental/components/NoteCell";
import { rentPaid } from "./property-rental/paidStatus";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import { guaranteeClass, PropertyRentalGuarantee } from "./PropertyRentalGuaranteeCell";
import { PropertyRentalTenant } from "./PropertyRentalTenantCell";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

export type RentalUnit = PropertyRentalPageState["units"][number];
/** A location group's heading, or one of its units. */
export type RentalLine =
  { kind: "group"; group: string; units: RentalUnit[]; index: number } | { kind: "unit"; u: RentalUnit };
type RentalColumn = DataTableColumn<RentalLine>;

/** A unit owned or leased by another module is only shown here. */
export const canManageUnit = (u: RentalUnit) => !u.isShared && !u.isInternalLeaseProjection;

/** A column that only units fill in; the group heading spreads over it. */
export function unitColumn({
  cell,
  className,
  ...column
}: Omit<RentalColumn, "cell" | "className"> & {
  cell: (u: RentalUnit) => ReactNode;
  className?: string | ((u: RentalUnit) => string);
}): RentalColumn {
  return {
    ...column,
    colSpan: (line) => (line.kind === "group" ? 0 : 1),
    cell: (line) => (line.kind === "unit" ? cell(line.u) : ""),
    className:
      typeof className === "function" ? (line) => (line.kind === "unit" ? className(line.u) : undefined) : className,
  };
}

type FormatMoney = ReturnType<typeof useRentalDisplayMoney>;
const SOFT_DATE = "whitespace-nowrap text-muted-foreground";

/** Rent, guarantee and balance; the landlord's list has no separate prepaid column. */
export function rentalMoneyColumns(isPropertiesRental: boolean, formatMoney: FormatMoney): RentalColumn[] {
  const prepaidOf = (u: RentalUnit) => Math.max(u.prepaidCredit ?? 0, 0);
  const columns: (RentalColumn | false)[] = [
    unitColumn({
      id: "rent",
      header: propertyRentalText("property-rental.monthlyRent"),
      numeric: true,
      cell: ({ contract }) => (contract ? formatMoney(contract.rentalAmount, contract.currency) : "—"),
    }),
    unitColumn({
      id: "guarantee",
      header: propertyRentalText("property-rental.guarantee"),
      numeric: true,
      className: (u) => `font-semibold ${guaranteeClass(u, isPropertiesRental)}`,
      cell: (u) => <PropertyRentalGuarantee u={u} isPropertiesRental={isPropertiesRental} />,
    }),
    unitColumn({
      id: "balance",
      header: propertyRentalText(isPropertiesRental ? "property-rental.tenantBalance" : "property-rental.outstanding2"),
      numeric: true,
      className: (u) =>
        `font-semibold ${unitBalanceClass(u.outstanding ?? 0, u.prepaidCredit ?? 0, isPropertiesRental)}`,
      cell: (u) => <UnitBalance u={u} isPropertiesRental={isPropertiesRental} />,
    }),
    !isPropertiesRental &&
      unitColumn({
        id: "prepaid",
        header: propertyRentalText("property-rental.prepaidCredit"),
        numeric: true,
        className: (u) => (prepaidOf(u) > 0 ? "text-success-soft-foreground" : "text-muted-foreground"),
        cell: (u) => (u.contract ? formatMoney(prepaidOf(u), u.contract.currency) : "—"),
      }),
    unitColumn({
      id: "scheduled",
      header: propertyRentalText("property-rental.scheduled"),
      numeric: true,
      className: "text-muted-foreground",
      cell: (u) => ((u.scheduledAmount ?? 0) > 0 ? formatMoney(u.scheduledAmount, u.contract?.currency) : "—"),
    }),
  ];
  return columns.filter((column) => column !== false);
}

/** Tenant and the contract's note. */
export function rentalTenantColumns(tenantMenu: ReactNode): RentalColumn[] {
  return [
    unitColumn({
      id: "tenant",
      header: propertyRentalText("property-rental.tenant"),
      headerMenu: tenantMenu,
      cell: (u) => <PropertyRentalTenant u={u} />,
    }),
    unitColumn({
      id: "note",
      header: propertyRentalText("property-rental.note"),
      phone: "wide",
      cell: (u) => <ContractNote u={u} />,
    }),
  ];
}

/** When rent is next due and when the contract began. */
export function rentalDateColumns(): RentalColumn[] {
  return [
    unitColumn({
      id: "nextDue",
      header: propertyRentalText("property-rental.nextPaymentDue"),
      className: SOFT_DATE,
      cell: (u) => {
        const due = u.nextPaymentDueDate === undefined ? u.nextBillingDate : u.nextPaymentDueDate;
        return (
          <>
            {due ? formatDate(due) : "—"}
            {u.paidThrough && (
              <span className="block text-xs text-success-soft-foreground">
                {propertyRentalText("property-rental.paidThrough")} {formatDate(u.paidThrough)}
              </span>
            )}
          </>
        );
      },
    }),
    unitColumn({
      id: "start",
      header: propertyRentalText("property-rental.start"),
      className: SOFT_DATE,
      cell: (u) => (u.contract ? formatDate(u.contract.startDate) : "—"),
    }),
  ];
}

/** What the tenant owes, or on the landlord's list what is prepaid. */
function UnitBalance({ u, isPropertiesRental }: { u: RentalUnit; isPropertiesRental: boolean }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const outstanding = u.outstanding ?? 0;
  const prepaid = u.prepaidCredit ?? 0;
  const shown = isPropertiesRental && outstanding <= 0 ? Math.max(prepaid, 0) : outstanding;
  return (
    <>
      {!isPropertiesRental && rentPaid(u) && (
        <span className="block text-xs text-success-soft-foreground">{t("property-rental.paid2")}</span>
      )}
      {u.outstanding !== null ? fmtMoneyCurrency(shown, u.contract?.currency) : "—"}
    </>
  );
}

/** Note of the contract; read-only on a lease shown from another module. */
function ContractNote({ u }: { u: RentalUnit }) {
  const contract = u.contract;
  return contract && !u.isInternalLeaseProjection ? (
    <NoteCell contractId={contract.id} note={contract.notes} testId={`unit-${u.id}`} />
  ) : (
    <span className="text-muted-foreground">{contract?.notes || "—"}</span>
  );
}

export function UnitRowActions({
  u,
  setOpenUnitId,
  setConfirmDeleteUnitId,
}: { u: RentalUnit } & Pick<PropertyRentalPageState, "setOpenUnitId" | "setConfirmDeleteUnitId">) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="flex items-center justify-end gap-1">
      {canManageUnit(u) && (
        <Button
          size="icon"
          variant="ghost"
          className="text-muted-foreground hover:text-destructive"
          aria-label={t("property-rental.delete", { unitNumber: String(u.unitNumber) })}
          onClick={() => setConfirmDeleteUnitId(u.id)}
          data-testid={`button-delete-unit-${u.id}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="text-muted-foreground"
        aria-label={t("property-rental.manage", { unitNumber: String(u.unitNumber) })}
        onClick={() => setOpenUnitId(u.id)}
      >
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
      </Button>
    </div>
  );
}

function unitBalanceClass(outstanding: number, prepaid: number, isPropertiesRental: boolean) {
  return outstanding > 0
    ? isPropertiesRental
      ? "text-success-soft-foreground"
      : "text-destructive-soft-foreground"
    : prepaid > 0 && isPropertiesRental
      ? "text-destructive-soft-foreground"
      : "text-muted-foreground";
}
