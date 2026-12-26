/**
 * ManualEntryCard — extracted sub-component.
 *
 * Extracted from FactoryImport.tsx during the Phase 4 god-file split.
 */
import type { ReactElement } from "react";
import { Plus, Trash2, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { labelled } from "../../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog } from "@/i18n/catalog/factory-containers";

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
  renderRow,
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
  renderRow: (row: T, i: number, onChange: (i: number, field: keyof T & string, value: string) => void) => ReactElement;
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
        <div className="border rounded-md overflow-auto">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                {columns.map((col) => (
                  <TableHead key={col}>{col}</TableHead>
                ))}
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => (
                <TableRow key={i}>
                  {renderRow(row, i, onChange)}
                  <TableCell>
                    {rows.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onRemove(i)}
                        {...labelled(t("factory-containers.remove"), `button-remove-row-${i}`)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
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
      <Button onClick={onSubmit} disabled={isPending} data-testid="button-submit-manual">
        {isPending && <Loader2 className="h-4 w-4 me-1 animate-spin" />}
        {t("factory-containers.import")}
      </Button>
    </div>
  );
}
