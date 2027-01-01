import type { CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { ReactNode } from "react";
// Buttons at the end of an order in the invoices table (./invoiceColumns.tsx).
import { Eye, EyeOff, RotateCcw, UserRoundCog, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { type InvoiceOrderRowContext } from "./InvoiceOrderRowParts";
import { labelled } from "../shared/factoryA11yProps";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { InvoiceDownloadMenu } from "./InvoiceDownloadMenu";

export function InvoiceOrderActions({
  isAdmin,
  onChangeCustomer,
  onDeleteOrder,
  onDownload,
  onRevertOrder,
  onRowClick,
  onToggleHideOrder,
  order,
  recordChanges,
  unfinalizePending,
}: Pick<
  InvoiceOrderRowContext,
  | "isAdmin"
  | "onChangeCustomer"
  | "onDeleteOrder"
  | "onDownload"
  | "onRevertOrder"
  | "onRowClick"
  | "onToggleHideOrder"
  | "unfinalizePending"
> & { order: CustomerOrder; recordChanges: ExistingRecordChangeAccess }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <StopRowActivation className="flex items-center gap-1">
      <FactoryDocumentCompareButton kind="invoice" id={order.id} />
      <UnhideLoadingButton recordChanges={recordChanges} order={order} onToggleHideOrder={onToggleHideOrder} />
      <InvoiceDownloadMenu order={order} isAdmin={isAdmin} onDownload={onDownload} />
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onRowClick(order)}
        {...labelled(t("factory-sales.viewDetails"), `button-view-order-${order.id}`)}
      >
        <Eye className="h-4 w-4" />
      </Button>
      {isAdmin && recordChanges.allowed && order.status === "LOADING" && (
        <ChangeCustomerButton order={order} onChangeCustomer={onChangeCustomer} />
      )}
      {order.status === "FINALIZED" ? (
        <ConfirmedRowAction
          icon={<RotateCcw className="h-4 w-4 text-muted-foreground" />}
          label={t("factory-sales.revertToVerified")}
          title={t("factory-sales.revertToVerified")}
          description={tNode("factory-sales.thisWillRevertInvoice", {
            invoiceNumber: order.invoiceNumber,
            customerName: order.customerName,
          })}
          confirmLabel={t("factory-sales.revertToVerified")}
          onConfirm={() => onRevertOrder(order.id)}
          disabled={unfinalizePending}
          recordChanges={recordChanges}
          testIds={["revert-order", "revert"]}
          orderId={order.id}
        />
      ) : (
        <ConfirmedRowAction
          icon={<Trash2 className="h-4 w-4 text-destructive" />}
          label={t("factory-sales.deleteLoading")}
          title={t("factory-sales.deleteLoading2")}
          description={tNode("factory-sales.deleteLoadingForIts", {
            invoiceNumber: order.invoiceNumber || `#${order.id}`,
            customerName: order.customerName,
          })}
          confirmLabel={t("factory-sales.delete")}
          onConfirm={() => onDeleteOrder(order.id)}
          recordChanges={recordChanges}
          testIds={["delete-order", "delete"]}
          orderId={order.id}
        />
      )}
    </StopRowActivation>
  );
}

function ChangeCustomerButton({
  order,
  onChangeCustomer,
}: Pick<InvoiceOrderRowContext, "onChangeCustomer"> & { order: CustomerOrder }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      title={t("factory-sales.changeLoadingCustomer")}
      data-testid={`button-change-loading-customer-${order.id}`}
      onClick={() => onChangeCustomer(order.id)}
    >
      <UserRoundCog className="h-4 w-4" />
    </Button>
  );
}

/** An icon button that asks before it acts. */
function ConfirmedRowAction({
  icon,
  label,
  title,
  description,
  confirmLabel,
  onConfirm,
  disabled = false,
  recordChanges,
  testIds: [openTestId, answerTestId],
  orderId,
}: {
  icon: ReactNode;
  label: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
  recordChanges: ExistingRecordChangeAccess;
  testIds: [open: string, answer: string];
  orderId: number;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled || !recordChanges.allowed}
          title={recordChanges.reason ?? undefined}
          aria-label={recordChanges.reason ?? label}
          data-testid={`button-${openTestId}-${orderId}`}
        >
          {icon}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid={`button-cancel-${answerTestId}-${orderId}`}>
            {t("factory-sales.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} data-testid={`button-confirm-${answerTestId}-${orderId}`}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function UnhideLoadingButton({
  recordChanges,
  order,
  onToggleHideOrder,
}: {
  recordChanges: ExistingRecordChangeAccess;
  order: CustomerOrder;
  onToggleHideOrder: (order: CustomerOrder) => void;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      variant="ghost"
      size="icon"
      title={
        recordChanges.reason ?? (order.isHidden ? t("factory-sales.unhideLoading") : t("factory-sales.hideLoading"))
      }
      disabled={!recordChanges.allowed}
      data-testid={`button-hide-order-${order.id}`}
      onClick={() => onToggleHideOrder(order)}
    >
      {order.isHidden ? (
        <Eye className="h-4 w-4 text-muted-foreground" />
      ) : (
        <EyeOff className="h-4 w-4 text-muted-foreground" />
      )}
    </Button>
  );
}
