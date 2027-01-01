/**
 * ManualEntryCard — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import type { ReactElement } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { labelled } from "../../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";
import { DataTable } from "@/components/ui/data-table";

export function ManualEntryCard<T>({
  title,
  columns,
  rows,
  onAdd,
  onRemove,
  onChange,
  onSubmit,
  isPending,
  onBack,
  cells,
}: {
  title: string;
  columns: string[];
  rows: T[];
  onAdd: () => void;
  onRemove: (i: number) => void;
  onChange: (i: number, field: keyof T & string, value: string) => void;
  onSubmit: () => void;
  isPending: boolean;
  onBack: () => void;
  /** The field of each column, in the order of `columns`. */
  cells: ((row: T, i: number, onChange: (i: number, field: keyof T & string, value: string) => void) => ReactElement)[];
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-lg">{title}</CardTitle>
          <CancelSection onBack={onBack} onAdd={onAdd} onSubmit={onSubmit} isPending={isPending} />
        </div>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={[
            ...columns.map((header, position) => ({
              id: header,
              header,
              cell: (row: T, i: number) => cells[position](row, i, onChange),
            })),
            {
              id: "remove",
              header: "",
              width: "2.5rem",
              phone: "actions",
              cell: (_row, i) =>
                rows.length > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(i)}
                    {...labelled(t("factory-containers.remove"), `button-remove-row-${i}`)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                ),
            },
          ]}
          rows={rows}
          rowKey={(_row, i) => i}
        />
      </CardContent>
    </Card>
  );
}

function CancelSection({
  onBack,
  onAdd,
  onSubmit,
  isPending,
}: {
  onBack: () => void;
  onAdd: () => void;
  onSubmit: () => void;
  isPending: boolean;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={onBack} data-testid="button-back-manual">
        <X className="h-4 w-4 me-1" /> {t("factory-containers.cancel")}
      </Button>
      <Button variant="outline" onClick={onAdd} data-testid="button-add-row">
        <Plus className="h-4 w-4 me-1" /> {t("factory-containers.addRow")}
      </Button>
      <Button
        onClick={onSubmit}
        isLoading={isPending && t("factory-containers.import")}
        data-testid="button-submit-manual"
      >
        {t("factory-containers.import")}
      </Button>
    </div>
  );
}
