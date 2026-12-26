import { monthShortName } from "@/lib/format/dates";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MoneyAmount } from "@/components/MoneyAmount";
import type { RentalModule } from "@/pages/properties/config/rentalModulePolicy";
import { rentalPaymentDeletionImpact } from "@/pages/properties/config/rentalPaymentPresentation";
import type { PaymentRow } from "../../RentalPaymentsLogModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** Shared confirmation for all rental modules. Authorization and retirement
 * remain server-owned; this dialog only describes the consequences.
 */
export function RentalPaymentDeleteDialog({
  payment,
  module,
  pending,
  onClose,
  onConfirm,
}: {
  payment: PaymentRow | null;
  module: RentalModule;
  pending: boolean;
  onClose: () => void;
  onConfirm: (id: number) => Promise<unknown>;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <ConfirmDialog
      open={payment !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("property-rental.deleteThisPayment")}
      tone="destructive"
      confirmText={t("property-rental.yesDeletePayment")}
      confirmButtonTestId="button-confirm-delete-payment"
      loading={pending}
      description={
        payment ? (
          <>
            {tNode("property-rental.thisWillRemoveThe", {
              strong: (
                <strong>
                  <MoneyAmount amount={payment.amount} currency={payment.currency ?? "USD"} />
                </strong>
              ),
              tenantName: <strong>{payment.tenantName ?? "—"}</strong>,
              MONTH_NAMES: monthShortName(payment.forMonth) || "—",
              forYear: payment.forYear,
              rentalPaymentDeletionImpact: rentalPaymentDeletionImpact(module),
            })}
          </>
        ) : undefined
      }
      onConfirm={async () => {
        if (payment) await onConfirm(payment.id);
      }}
    />
  );
}
