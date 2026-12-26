import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

interface ContainerToolbarProps {
  onExportExcel: () => void;
  onExportAllFull: () => void;
  propertiesMode?: boolean;
  canExportFiltered?: boolean;
  canImport?: boolean;
}

export function ContainerToolbar({
  onExportExcel,
  onExportAllFull,
  propertiesMode = false,
  canExportFiltered = true,
  canImport = true,
}: ContainerToolbarProps) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className="flex w-full flex-wrap gap-2 *:flex-auto sm:w-auto sm:*:flex-none">
      <ReportExportMenu
        align="start"
        data-testid="button-export-dropdown"
        options={[
          {
            id: "filtered",
            kind: "excel",
            label: t("containers.exportExcelFiltered"),
            disabled: !canExportFiltered,
            onSelect: onExportExcel,
            testId: "button-export-excel",
          },
          {
            id: "full",
            kind: "excel",
            label: t("containers.exportAllFull"),
            onSelect: onExportAllFull,
            testId: "button-export-all-full",
          },
        ]}
      />

      {canImport && (
        <Link href={propertiesMode ? "/properties/po-import" : "/po-import"}>
          <Button className="gap-2" data-testid="button-add-container">
            <Plus className="h-4 w-4" />
            {t("containers.importPo")}
          </Button>
        </Link>
      )}
    </div>
  );
}
