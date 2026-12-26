import { Button } from "@/components/ui/button";
import { Loader2, Plus } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateText, accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";

export function FormButtons({
  onCancel,
  isPending,
  submitLabel = accountingcreateText("accountingcreate.create"),
}: {
  onCancel: () => void;
  isPending: boolean;
  submitLabel?: string;
}) {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/70 pt-5">
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={isPending}
        data-testid="button-cancel"
        className="rounded-lg"
      >
        {t("accountingcreate.clearFields")}
      </Button>
      <Button type="submit" disabled={isPending} data-testid="button-save" className="gap-2 rounded-lg px-5">
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Plus className="h-4 w-4" aria-hidden="true" />
        )}
        {isPending ? t("accountingcreate.creating") : submitLabel}
      </Button>
    </div>
  );
}
