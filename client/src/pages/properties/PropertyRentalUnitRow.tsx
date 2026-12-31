import { formatDate } from "@/lib/format";
import { ChevronRight, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";
import { NoteCell } from "./property-rental/components/NoteCell";
import { rentPaid } from "./property-rental/paidStatus";
import { useRentalDisplayMoney } from "./property-rental/rentalDisplayCurrency";
import { PropertyRentalGuaranteeCell } from "./PropertyRentalGuaranteeCell";
import { PropertyRentalTenantCell } from "./PropertyRentalTenantCell";
import type { PropertyRentalPageState } from "./usePropertyRentalPageState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

type RentalUnit = PropertyRentalPageState["units"][number];

/** One rental unit in the units table: tenant, rent, balance and the row actions. */
export function PropertyRentalUnitRow({
  u,
  isPropertiesRental,
  selectedContractIds,
  toggleSelect,
  setOpenUnitId,
  setConfirmDeleteUnitId,
}: { u: RentalUnit } & Pick<
  PropertyRentalPageState,
  "isPropertiesRental" | "selectedContractIds" | "toggleSelect" | "setOpenUnitId" | "setConfirmDeleteUnitId"
>) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const contract = u.contract;
  const canManageUnit = !u.isShared && !u.isInternalLeaseProjection;
  const selected = !!contract && selectedContractIds.has(contract.id);
  return (
    <TableRow
      key={u.id}
      className="cursor-pointer"
      data-state={selected ? "selected" : undefined}
      onClick={() => setOpenUnitId(u.id)}
      data-testid={`row-unit-${u.id}`}
    >
      <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
        {contract && canManageUnit && (
          <Checkbox
            checked={selected}
            onCheckedChange={() => toggleSelect(contract.id)}
            data-testid={`checkbox-unit-${u.id}`}
            aria-label={t("property-rental.select", { unitNumber: String(u.unitNumber) })}
          />
        )}
      </TableCell>
      <TableCell className="font-semibold">{u.unitNumber}</TableCell>
      <UnitSizeCell u={u} />
      <PropertyRentalTenantCell u={u} />
      <ContractNoteCell u={u} />
      <TableCell className="text-end tabular-nums">
        {contract ? fmtMoneyCurrency(contract.rentalAmount, contract.currency) : "—"}
      </TableCell>
      <PropertyRentalGuaranteeCell u={u} isPropertiesRental={isPropertiesRental} />
      <BalanceCell u={u} isPropertiesRental={isPropertiesRental} />
      {!isPropertiesRental && <PrepaidRentCell u={u} />}
      <TableCell className="text-end tabular-nums text-muted-foreground">
        {(u.scheduledAmount ?? 0) > 0 ? fmtMoneyCurrency(u.scheduledAmount, contract?.currency) : "—"}
      </TableCell>
      <ContractDateCells u={u} />
      <UnitRowActions
        u={u}
        canManageUnit={canManageUnit}
        setOpenUnitId={setOpenUnitId}
        setConfirmDeleteUnitId={setConfirmDeleteUnitId}
      />
    </TableRow>
  );
}

function UnitSizeCell({ u }: { u: RentalUnit }) {
  return (
    <TableCell className="whitespace-nowrap text-muted-foreground">
      {u.dimensions ? <span className="font-medium text-foreground">{u.dimensions}</span> : u.size || "—"}
    </TableCell>
  );
}

/** What the tenant owes, or on the landlord's list what is prepaid. */
function BalanceCell({ u, isPropertiesRental }: { u: RentalUnit; isPropertiesRental: boolean }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const outstanding = u.outstanding ?? 0;
  const prepaid = u.prepaidCredit ?? 0;
  const shown = isPropertiesRental && outstanding <= 0 ? Math.max(prepaid, 0) : outstanding;
  return (
    <TableCell
      className={`text-end tabular-nums font-semibold ${unitBalanceClass(outstanding, prepaid, isPropertiesRental)}`}
    >
      {!isPropertiesRental && rentPaid(u) && (
        <span className="block text-xs text-success-soft-foreground">{t("property-rental.paid2")}</span>
      )}
      {u.outstanding !== null ? fmtMoneyCurrency(shown, u.contract?.currency) : "—"}
    </TableCell>
  );
}

/** Note of the contract; read-only on a lease shown from another module. */
function ContractNoteCell({ u }: { u: RentalUnit }) {
  const contract = u.contract;
  return (
    <TableCell>
      {contract && !u.isInternalLeaseProjection ? (
        <NoteCell contractId={contract.id} note={contract.notes} testId={`unit-${u.id}`} />
      ) : (
        <span className="text-muted-foreground">{contract?.notes || "—"}</span>
      )}
    </TableCell>
  );
}

function PrepaidRentCell({ u }: { u: RentalUnit }) {
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const prepaid = u.prepaidCredit ?? 0;
  return (
    <TableCell
      className={`text-end tabular-nums ${prepaid > 0 ? "text-success-soft-foreground" : "text-muted-foreground"}`}
    >
      {u.contract ? fmtMoneyCurrency(Math.max(prepaid, 0), u.contract.currency) : "—"}
    </TableCell>
  );
}

/** When rent is next due and when the contract began. */
function ContractDateCells({ u }: { u: RentalUnit }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const due = u.nextPaymentDueDate === undefined ? u.nextBillingDate : u.nextPaymentDueDate;
  return (
    <>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        {due ? formatDate(due) : "—"}
        {u.paidThrough && (
          <span className="block text-xs text-success-soft-foreground">
            {t("property-rental.paidThrough")} {formatDate(u.paidThrough)}
          </span>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap text-muted-foreground">
        {u.contract ? formatDate(u.contract.startDate) : "—"}
      </TableCell>
    </>
  );
}

function UnitRowActions({
  u,
  canManageUnit,
  setOpenUnitId,
  setConfirmDeleteUnitId,
}: { u: RentalUnit; canManageUnit: boolean } & Pick<
  PropertyRentalPageState,
  "setOpenUnitId" | "setConfirmDeleteUnitId"
>) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <TableCell className="text-end" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-end gap-1">
        {canManageUnit && (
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
    </TableCell>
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
