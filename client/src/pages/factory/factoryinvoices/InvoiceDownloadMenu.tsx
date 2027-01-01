// Downloads of an order in the invoices table (./InvoiceOrderActions.tsx).
import { FACTORY_INVOICE_DOWNLOADS } from "@/lib/api/factoryInvoicePaths";
import type { CustomerOrder } from "@/pages/factory/factoryinvoices/types";
import { Container, Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type InvoiceOrderRowContext } from "./InvoiceOrderRowParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function InvoiceDownloadMenu({
  order,
  isAdmin,
  onDownload,
}: Pick<InvoiceOrderRowContext, "isAdmin" | "onDownload"> & { order: CustomerOrder }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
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
          onClick={() => onDownload(FACTORY_INVOICE_DOWNLOADS.excel(order.id), "invoice.xlsx")}
          data-testid={`button-download-excel-${order.id}`}
        >
          <FileSpreadsheet className="h-4 w-4 me-2" />
          {t("factory-sales.excel")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onDownload(FACTORY_INVOICE_DOWNLOADS.excelNoCharges(order.id), "invoice-no-charges.xlsx")}
          data-testid={`button-download-excel-no-charges-${order.id}`}
        >
          <FileSpreadsheet className="h-4 w-4 me-2" />
          {t("factory-sales.excelNoCharges")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onDownload(FACTORY_INVOICE_DOWNLOADS.pdf(order.id), "invoice.pdf")}
          data-testid={`button-download-pdf-${order.id}`}
        >
          <FileText className="h-4 w-4 me-2" />
          PDF
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => onDownload(FACTORY_INVOICE_DOWNLOADS.pdfNoCharges(order.id), "invoice-no-charges.pdf")}
          data-testid={`button-download-pdf-no-charges-${order.id}`}
        >
          <FileText className="h-4 w-4 me-2" />
          {t("factory-sales.pdfNoCharges")}
        </DropdownMenuItem>
        {isAdmin && (
          <DropdownMenuItem
            onClick={() => onDownload(FACTORY_INVOICE_DOWNLOADS.loadingStatus(order.id), "loading-status.xlsx")}
            data-testid={`button-download-loading-status-${order.id}`}
          >
            <Container className="h-4 w-4 me-2" />
            {t("factory-sales.loadingStatusBaleRefs")}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
