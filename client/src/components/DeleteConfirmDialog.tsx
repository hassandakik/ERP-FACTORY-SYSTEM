import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsText, panelsCatalog } from "@/i18n/catalog/panels";

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
}

/** ConfirmDialog with the app's standard wording for a permanent delete. */
export function DeleteConfirmDialog({
  title = "ARE YOU SURE YOU WANT TO DELETE THIS?",
  description = panelsText("panels.thisActionCannotBe"),
  ...dialog
}: DeleteConfirmDialogProps) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <ConfirmDialog
      {...dialog}
      title={title}
      description={description}
      confirmText={t("panels.delete")}
      tone="destructive"
    />
  );
}
