import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import type { Location } from "../../stocktransferform/types";
import type { StateSetter, TransferFormServices } from "../transferFormTypes";
import { ImportTransferExcelDialog } from "./ImportTransferExcelDialog";
import { type TransferExcelImport as ExcelImport, useTransferExcelImport } from "./useTransferExcelImport";

/** The Excel import of the ERP transfer form, with the question it asks when some rows are invalid. */
export function TransferExcelImport({
  services,
  locations,
  open,
  setOpen,
}: {
  services: TransferFormServices;
  locations: Location[];
  open: boolean;
  setOpen: StateSetter<boolean>;
}) {
  const excelImport = useTransferExcelImport(services, setOpen);
  return (
    <>
      <ImportTransferExcelDialog excelImport={excelImport} locations={locations} open={open} setOpen={setOpen} />
      <ImportWithErrorsConfirm excelImport={excelImport} />
    </>
  );
}

function ImportWithErrorsConfirm({ excelImport }: { excelImport: ExcelImport }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const {
    handleConfirmedImport,
    importConfirmDialogOpen,
    importTotalItemsCount,
    importValidItemsCount,
    setImportConfirmDialogOpen,
  } = excelImport;
  return (
    <AlertDialog open={importConfirmDialogOpen} onOpenChange={setImportConfirmDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("vouchers.importWithValidationErrors")}</AlertDialogTitle>
          <AlertDialogDescription>
            {importValidItemsCount === 0 ? (
              <>{tNode("vouchers.allItemsHaveValidation", { importTotalItemsCount })}</>
            ) : (
              <>
                {tNode("vouchers.ofItemsHaveValidation", {
                  value: importTotalItemsCount - importValidItemsCount,
                  importTotalItemsCount,
                })}
                <br />
                <br />
                {tNode("vouchers.willBeTransferred", {
                  strong: <strong>{tNode("vouchers.validItemS", { importValidItemsCount })}</strong>,
                })}
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-import-cancel">{t("vouchers.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirmedImport} data-testid="button-import-confirm">
            {importValidItemsCount === 0 ? "OK" : t("vouchers.importItemS", { importValidItemsCount })}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
