import { formatDate } from "@/lib/format";
import { guaranteePaid, rentPaid } from "../paidStatus";
import { Trash2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErpMobileRecordCard, ErpMobileRecordGroup, ErpMobileRecordList } from "@/components/ui/erp-mobile-records";
import type { Unit } from "../types";
import { useRentalDisplayMoney } from "../rentalDisplayCurrency";
import { NoteCell } from "./NoteCell";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";

interface RentalUnitCardsProps {
  landlordView?: boolean;
  grouped: Array<[string, Unit[]]>;
  selectedContractIds: Set<number>;
  onToggleSelect: (contractId: number) => void;
  onOpenUnit: (unitId: number) => void;
  onDeleteUnit: (unitId: number) => void;
  onRenameGroup?: (group: string, groupUnits: Unit[]) => void;
  canRenameGroup?: (groupUnits: Unit[]) => boolean;
}

/**
 * Phone presentation of the rental units table: one card per unit, grouped by location. The card
 * shows the same figures as the table row (tenant, rent, outstanding and credit, guarantee, next
 * billing); tapping it opens the existing unit dialog, where payments and contract changes live.
 */
export function RentalUnitCards({
  grouped,
  landlordView = false,
  selectedContractIds,
  onToggleSelect,
  onOpenUnit,
  onDeleteUnit,
  onRenameGroup,
  canRenameGroup,
}: RentalUnitCardsProps) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div className="space-y-4" data-testid="rental-unit-cards">
      {grouped.map(([group, groupUnits]) => (
        <ErpMobileRecordGroup
          key={group}
          label={
            <span className="inline-flex items-center gap-2">
              <span>{group}</span>
              {onRenameGroup && canRenameGroup?.(groupUnits) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={t("property-rental.renameLocationGroup", { group: String(group) })}
                  onClick={() => onRenameGroup(group, groupUnits)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              )}
            </span>
          }
          meta={groupUnits.length}
          data-testid={`group-units-${group}`}
        >
          <ErpMobileRecordList>
            {groupUnits.map((unit) => (
              <RentalUnitCard
                key={unit.id}
                unit={unit}
                landlordView={landlordView}
                selected={!!unit.contract && selectedContractIds.has(unit.contract.id)}
                onToggleSelect={onToggleSelect}
                onOpen={() => onOpenUnit(unit.id)}
                onDelete={() => onDeleteUnit(unit.id)}
              />
            ))}
          </ErpMobileRecordList>
        </ErpMobileRecordGroup>
      ))}
    </div>
  );
}

/** Rent paid ahead. */
const prepaidCreditField = (
  fmtMoneyCurrency: (amount: string | number | null | undefined, currency?: string | null) => string,
  credit: number,
  currency: string | undefined
) => ({
  label: propertyRentalText("property-rental.prepaidCredit"),
  value: fmtMoneyCurrency(Math.max(credit, 0), currency),
  numeric: true,
});

/** Says the unit belongs to another module or is shared. */
const sharingBadge = (unit: Unit) =>
  unit.isInternalLeaseProjection ? (
    <Badge className="text-xs">
      {unit.sourceModule === "ERP"
        ? propertyRentalText("property-rental.erpReference")
        : propertyRentalText("property-rental.factoryReference")}
    </Badge>
  ) : unit.isShared ? (
    <Badge className="text-xs">{propertyRentalText("property-rental.shared")}</Badge>
  ) : null;

/** The next unpaid period, or the next billing day when coverage was not read. */
const nextPaymentDue = (unit: Unit) =>
  unit.nextPaymentDueDate === undefined ? unit.nextBillingDate : unit.nextPaymentDueDate;

const scheduledField = (label: string, unit: Unit, money: ReturnType<typeof useRentalDisplayMoney>) => ({
  label,
  value: (unit.scheduledAmount ?? 0) > 0 ? money(unit.scheduledAmount, unit.contract?.currency) : "—",
  numeric: true,
});

/** Guarantee held or paid. */
const guaranteeField = (
  landlordView: boolean,
  contract: NonNullable<Unit["contract"]>,
  guarantee: string | number | undefined,
  fmtMoneyCurrency: (amount: string | number | null | undefined, currency?: string | null) => string,
  currency: string | undefined
) => ({
  label: landlordView
    ? propertyRentalText("property-rental.guaranteeHeld2")
    : propertyRentalText("property-rental.guarantee"),
  value:
    !landlordView && guaranteePaid(contract) && Number(guarantee) === Number(contract.guaranteeAmount)
      ? `Paid · ${fmtMoneyCurrency(guarantee, currency)}`
      : guarantee != null
        ? fmtMoneyCurrency(guarantee, currency)
        : "—",
  numeric: true,
});

function RentalUnitCard({
  unit,
  landlordView,
  selected,
  onToggleSelect,
  onOpen,
  onDelete,
}: {
  unit: Unit;
  landlordView: boolean;
  selected: boolean;
  onToggleSelect: (contractId: number) => void;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  // View Only and Create Only cannot delete existing units.
  const fmtMoneyCurrency = useRentalDisplayMoney();
  const deleteDisabledReason = useExistingRecordChangeAccess().reason;
  const contract = unit.contract;
  const currency = contract?.currency;
  const credit = unit.prepaidCredit ?? 0;
  const guarantee = unit.guaranteeRemaining ?? contract?.guaranteeAmount;
  const selectable = !!contract && !unit.isShared && !unit.isInternalLeaseProjection;
  const dimensions = unit.dimensions || unit.size;
  const balance = rentalUnitBalance(unit, landlordView, fmtMoneyCurrency);
  const nextDue = nextPaymentDue(unit);
  const buildContractFields = () =>
    contract
      ? [
          {
            label: t("property-rental.monthlyRent"),
            value: fmtMoneyCurrency(contract.rentalAmount, currency),
            numeric: true,
          },
          {
            label: t("property-rental.nextPaymentDue"),
            value: nextDue ? formatDate(nextDue) : "—",
          },
          ...(unit.paidThrough
            ? [{ label: t("property-rental.paidThrough"), value: formatDate(unit.paidThrough) }]
            : []),
          guaranteeField(landlordView, contract, guarantee, fmtMoneyCurrency, currency),
          { label: t("property-rental.start"), value: formatDate(contract.startDate) },
        ]
      : [];
  const renderUnitActions = () =>
    selectable || !unit.isShared ? (
      <>
        {selectable && (
          <label className="me-auto flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={selected}
              onCheckedChange={() => onToggleSelect(contract.id)}
              data-testid={`checkbox-unit-${unit.id}`}
            />
            <span>{t("property-rental.selectForPayment")}</span>
          </label>
        )}
        {!unit.isShared && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-10 w-10 text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (!deleteDisabledReason) onDelete();
            }}
            disabled={!!deleteDisabledReason}
            title={deleteDisabledReason ?? undefined}
            aria-label={
              deleteDisabledReason ?? t("property-rental.deleteUnit", { unitNumber: String(unit.unitNumber) })
            }
            data-testid={`button-delete-unit-${unit.id}`}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </>
    ) : undefined;
  const buildBalanceDetails = () =>
    contract
      ? [
          ...(!landlordView ? [prepaidCreditField(fmtMoneyCurrency, credit, currency)] : []),
          scheduledField(t("property-rental.scheduled"), unit, fmtMoneyCurrency),
        ]
      : [];
  const renderSharingBadge = () => sharingBadge(unit);
  return (
    <ErpMobileRecordCard
      data-testid={`card-unit-${unit.id}`}
      title={
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-mono">{unit.unitNumber}</span>
          <span className="min-w-0 wrap-break-word font-medium">{contract ? contract.tenantName : null}</span>
        </span>
      }
      subtitle={dimensions || undefined}
      badges={
        <>
          {!contract && (
            <Badge variant="secondary" className="text-xs">
              {t("property-rental.vacant")}
            </Badge>
          )}
          {contract?.isInternal && <Badge className="text-xs">{t("property-rental.internal")}</Badge>}
          {renderSharingBadge()}
        </>
      }
      value={
        balance ? (
          <span className={`block ${balance.tone}`}>
            <span className="block text-[11px] font-medium uppercase tracking-wide opacity-80" data-i18n-ui="">
              {balance.label}
            </span>
            {balance.text}
          </span>
        ) : undefined
      }
      fields={buildContractFields()}
      details={buildBalanceDetails()}
      onOpen={onOpen}
      openLabel={propertyRentalText("property-rental.openUnit", { unit: unit.unitNumber })}
      // The contract note stays editable in place, as in the table's Note column.
      children={
        contract ? (
          <div className="min-w-0 rounded-md border border-dashed px-2.5 py-2 [&>div]:max-w-none">
            <div
              className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              data-i18n-ui=""
            >
              {t("property-rental.note")}
            </div>
            {unit.isInternalLeaseProjection ? (
              <p className="text-sm">{contract.notes || "—"}</p>
            ) : (
              <NoteCell contractId={contract.id} note={contract.notes} testId={`unit-${unit.id}`} />
            )}
          </div>
        ) : undefined
      }
      selected={selected}
      actions={renderUnitActions()}
    />
  );
}

function rentalUnitBalance(
  unit: Unit,
  landlordView: boolean,
  fmtMoneyCurrency: ReturnType<typeof useRentalDisplayMoney>
) {
  const currency = unit.contract?.currency;
  const outstanding = unit.outstanding ?? 0;
  const credit = unit.prepaidCredit ?? 0;
  if (unit.outstanding === null) return null;
  if (outstanding > 0) return outstandingUnitBalance(unit, landlordView, fmtMoneyCurrency, outstanding);
  if (credit > 0 && landlordView) return creditUnitBalance(unit, fmtMoneyCurrency(credit, currency));
  return {
    label:
      !landlordView && rentPaid(unit)
        ? propertyRentalText("property-rental.paid2")
        : propertyRentalText("property-rental.outstanding2"),
    text: fmtMoneyCurrency(0, currency),
    tone: "text-muted-foreground",
  };
}

function outstandingUnitBalance(
  unit: Unit,
  landlordView: boolean,
  fmtMoneyCurrency: ReturnType<typeof useRentalDisplayMoney>,
  outstanding: number
) {
  const currency = unit.contract?.currency;
  return {
    label: unit.isInternalLeaseProjection
      ? propertyRentalText("property-rental.sourceBalanceReference")
      : landlordView
        ? propertyRentalText("property-rental.toCollect2")
        : propertyRentalText("property-rental.outstanding2"),
    text: fmtMoneyCurrency(outstanding, currency),
    tone: unit.isInternalLeaseProjection
      ? "text-muted-foreground"
      : landlordView
        ? "text-success-soft-foreground"
        : "text-destructive-soft-foreground",
  };
}

function creditUnitBalance(unit: Unit, text: string) {
  return {
    label: unit.isInternalLeaseProjection
      ? propertyRentalText("property-rental.sourceCreditReference")
      : propertyRentalText("property-rental.owedToTenant"),
    text,
    tone: unit.isInternalLeaseProjection ? "text-muted-foreground" : "text-destructive-soft-foreground",
  };
}
