import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ExportButton, ReportExportMenu } from "@/components/export/ReportExportMenu";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

interface PaymentReceiptHeaderActionsProps {
  canPrint: boolean;
  canExport: boolean;
  hasExport: boolean;
  printDisabledReason: string;
  handlePrint: () => void;
  handleExportVoucher?: (detailed: boolean) => void;
}

/** Print and Export controls of the payment/receipt voucher, shown in its action bar. */
export function PaymentReceiptHeaderActions({
  canPrint,
  canExport,
  hasExport,
  printDisabledReason,
  handlePrint,
  handleExportVoucher,
}: PaymentReceiptHeaderActionsProps) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <>
      {/* Print */}
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn("flex-none!", !canPrint && "cursor-not-allowed")}>
            <ExportButton
              kind="print"
              iconOnlyOnPhone
              variant="outline"
              disabled={!canPrint}
              onClick={handlePrint}
              data-testid="button-print"
              className={cn(!canPrint && "pointer-events-none")}
            />
          </span>
        </TooltipTrigger>
        {!canPrint && (
          <TooltipContent side="bottom" className="max-w-xs text-center">
            {printDisabledReason}
          </TooltipContent>
        )}
      </Tooltip>

      {/* Export */}
      {hasExport && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className={cn("flex-none!", !canExport && "cursor-not-allowed")}>
              <ReportExportMenu
                variant="outline"
                disabled={!canExport}
                data-testid="button-export"
                className={cn("whitespace-nowrap!", !canExport && "pointer-events-none")}
                options={[
                  {
                    id: "voucher-summary",
                    label: t("vouchers.summary"),
                    kind: "excel",
                    testId: "export-summary",
                    onSelect: () => handleExportVoucher?.(false),
                  },
                  {
                    id: "voucher-detailed",
                    label: t("vouchers.detailed"),
                    kind: "excel",
                    testId: "export-detailed",
                    onSelect: () => handleExportVoucher?.(true),
                  },
                ]}
              />
            </span>
          </TooltipTrigger>
          {!canExport && (
            <TooltipContent side="bottom" className="max-w-xs text-center">
              {printDisabledReason}
            </TooltipContent>
          )}
        </Tooltip>
      )}
    </>
  );
}
