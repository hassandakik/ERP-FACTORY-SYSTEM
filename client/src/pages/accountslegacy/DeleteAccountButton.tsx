import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function DeleteAccountButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <Button type="button" variant="destructive" onClick={onClick} disabled={disabled} data-testid="button-alter-delete">
      <Trash2 className="w-3.5 h-3.5 me-1.5" />
      {t("accounts.deleteLabel")}
    </Button>
  );
}
