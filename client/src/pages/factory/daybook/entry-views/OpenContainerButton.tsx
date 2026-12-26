import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

/** "Open Container" action shared by the container-linked daybook entry views. */
export function OpenContainerButton({
  containerId,
  onClose,
  onNavigate,
}: {
  containerId: number | null | undefined;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <Button
      size="sm"
      variant="default"
      onClick={() => {
        onClose();
        onNavigate(`/factory/containers?edit=${containerId}`);
      }}
      data-testid="button-open-container"
    >
      {t("factory-books.openContainer")}
    </Button>
  );
}
