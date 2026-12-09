import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";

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
  return (
    <div className="flex w-full flex-wrap gap-2 *:flex-auto sm:w-auto sm:*:flex-none">
      <ReportExportMenu
        align="start"
        data-testid="button-export-dropdown"
        options={[
          {
            id: "filtered",
            kind: "excel",
            label: "Export Excel (Filtered)",
            disabled: !canExportFiltered,
            onSelect: onExportExcel,
            testId: "button-export-excel",
          },
          {
            id: "full",
            kind: "excel",
            label: "Export All (Full)",
            onSelect: onExportAllFull,
            testId: "button-export-all-full",
          },
        ]}
      />

      {canImport && (
        <Link href={propertiesMode ? "/properties/po-import" : "/po-import"}>
          <Button className="gap-2" data-testid="button-add-container">
            <Plus className="h-4 w-4" />
            Import PO
          </Button>
        </Link>
      )}
    </div>
  );
}
