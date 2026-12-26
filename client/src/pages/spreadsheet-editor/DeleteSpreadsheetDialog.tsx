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
import { spreadsheetEditorCatalog } from "@/i18n/catalog/spreadsheet-editor";

export function DeleteSpreadsheetDialog(props: { open: boolean; onClose: () => void; onConfirm: () => void }) {
  const { t } = useModuleTranslation(spreadsheetEditorCatalog);
  return (
    <AlertDialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("spreadsheet-editor.deleteSpreadsheet")}</AlertDialogTitle>
          <AlertDialogDescription>{t("spreadsheet-editor.thisWillPermanentlyDelete")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">{t("spreadsheet-editor.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={props.onConfirm}
            className="bg-destructive text-destructive-foreground"
            data-testid="button-confirm-delete"
          >
            {t("spreadsheet-editor.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
