import type { CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./InvoiceOrderRow.tsx
import {
  Container,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  UserRoundCog,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FactoryDocumentCompareButton } from "../document-price-comparison/FactoryDocumentPriceComparison";
import { TableCell } from "@/components/ui/table";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type InvoiceOrderRowProps } from "./InvoiceOrderRowParts";
import { useInvoiceOrderRowState } from "./useInvoiceOrderRowState";
import { labelled } from "../shared/factoryA11yProps";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function InvoiceOrderRowTableCell({
  isAdmin,
  onChangeCustomer,
  onDeleteOrder,
  onDownload,
  onRevertOrder,
  onRowClick,
  onToggleHideOrder,
  order,
  recordChangeReason,
  recordChanges,
  unfinalizePending,
}: Pick<
  InvoiceOrderRowProps,
  | "isAdmin"
  | "onChangeCustomer"
  | "onDeleteOrder"
  | "onDownload"
  | "onRevertOrder"
  | "onRowClick"
  | "onToggleHideOrder"
  | "order"
  | "unfinalizePending"
> &
  Pick<ReturnType<typeof useInvoiceOrderRowState>, "recordChangeReason" | "recordChanges">) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableCell>
      <StopRowActivation className="flex items-center gap-1">
        <FactoryDocumentCompareButton kind="invoice" id={order.id} />
        <UnhideLoadingButton recordChanges={recordChanges} order={order} onToggleHideOrder={onToggleHideOrder} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              data-testid={`button-download-${order.id}`}
              title={t("factory-sales.downloadInvoice")}
            >
              <Download className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => onDownload(`/api/factory/customer-orders/${order.id}/export/excel`, "invoice.xlsx")}
              data-testid={`button-download-excel-${order.id}`}
            >
              <FileSpreadsheet className="h-4 w-4 me-2" />
              {t("factory-sales.excel")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                onDownload(
                  `/api/factory/customer-orders/${order.id}/export-excel?noCharges=1`,
                  "invoice-no-charges.xlsx"
                )
              }
              data-testid={`button-download-excel-no-charges-${order.id}`}
            >
              <FileSpreadsheet className="h-4 w-4 me-2" />
              {t("factory-sales.excelNoCharges")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onDownload(`/api/factory/customer-orders/${order.id}/export-pdf`, "invoice.pdf")}
              data-testid={`button-download-pdf-${order.id}`}
            >
              <FileText className="h-4 w-4 me-2" />
              PDF
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                onDownload(`/api/factory/customer-orders/${order.id}/export-pdf?noCharges=1`, "invoice-no-charges.pdf")
              }
              data-testid={`button-download-pdf-no-charges-${order.id}`}
            >
              <FileText className="h-4 w-4 me-2" />
              {t("factory-sales.pdfNoCharges")}
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem
                onClick={() =>
                  onDownload(`/api/factory/customer-orders/${order.id}/loading-status-export`, "loading-status.xlsx")
                }
                data-testid={`button-download-loading-status-${order.id}`}
              >
                <Container className="h-4 w-4 me-2" />
                {t("factory-sales.loadingStatusBaleRefs")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onRowClick(order)}
          {...labelled(t("factory-sales.viewDetails"), `button-view-order-${order.id}`)}
        >
          <Eye className="h-4 w-4" />
        </Button>
        {isAdmin && recordChanges.allowed && order.status === "LOADING" && (
          <Button
            variant="ghost"
            size="icon"
            title={t("factory-sales.changeLoadingCustomer")}
            data-testid={`button-change-loading-customer-${order.id}`}
            onClick={() => onChangeCustomer(order.id)}
          >
            <UserRoundCog className="h-4 w-4" />
          </Button>
        )}
        {order.status === "FINALIZED" && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={unfinalizePending || !recordChanges.allowed}
                title={recordChangeReason}
                aria-label={recordChanges.reason ?? t("factory-sales.revertToVerified")}
                data-testid={`button-revert-order-${order.id}`}
              >
                <RotateCcw className="h-4 w-4 text-muted-foreground" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("factory-sales.revertToVerified")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {tNode("factory-sales.thisWillRevertInvoice", {
                    invoiceNumber: order.invoiceNumber,
                    customerName: order.customerName,
                  })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel data-testid={`button-cancel-revert-${order.id}`}>
                  {t("factory-sales.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => onRevertOrder(order.id)}
                  data-testid={`button-confirm-revert-${order.id}`}
                >
                  {t("factory-sales.revertToVerified")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        {order.status !== "FINALIZED" && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!recordChanges.allowed}
                title={recordChangeReason}
                aria-label={recordChanges.reason ?? t("factory-sales.deleteLoading")}
                data-testid={`button-delete-order-${order.id}`}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("factory-sales.deleteLoading2")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {tNode("factory-sales.deleteLoadingForIts", {
                    invoiceNumber: order.invoiceNumber || `#${order.id}`,
                    customerName: order.customerName,
                  })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel data-testid={`button-cancel-delete-${order.id}`}>
                  {t("factory-sales.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => onDeleteOrder(order.id)}
                  data-testid={`button-confirm-delete-${order.id}`}
                >
                  {t("factory-sales.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </StopRowActivation>
    </TableCell>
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
