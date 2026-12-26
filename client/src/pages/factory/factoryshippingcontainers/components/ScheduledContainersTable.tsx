import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { scheduledColumns } from "../shippingColumnRules";
/** Scheduled containers — a separate company-scoped schedule above container availability. */
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { ActionsHead } from "./ActionsHead";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Check, ChevronDown, ChevronRight, Loader2, Plus, Trash2, X } from "lucide-react";
import { useScheduledContainersTableState } from "./useScheduledContainersTableState";
import { ScheduledContainersTableTableRow } from "./ScheduledContainersTableTableRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

/** The column heading names an edit field that has no placeholder of its own. */
const editCell = (label: string) => ({ "aria-label": label, className: "h-7 text-xs" });

export function ScheduledContainersTable() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const model = useScheduledContainersTableState();
  const { editing } = model;
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const resolveCanFilter = () => !model.isLoading && !model.isError && !model.adding && !editing;
  const canFilter = resolveCanFilter();
  const rules = useToolbarColumnRules(
    canFilter ? model.activeRows : [],
    scheduledColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, canFilter]),
    "shipping-scheduled",
    t("factory-loading.scheduledContainerFilters")
  );
  const shown = canFilter ? rules.filteredRows : model.activeRows;
  const renderChevronRight = () => (
    <div className={`flex items-center justify-between px-4 py-3 bg-muted/20 ${model.expanded ? "border-b" : ""}`}>
      <ScheduledContainersSection model={model} />
      {model.canAddRow && (
        <Button
          size="sm"
          onClick={() => {
            model.setExpanded(true);
            model.setAdding(true);
          }}
          disabled={model.adding}
          data-testid="button-add-scheduled"
        >
          <Plus className="h-3.5 w-3.5 me-1" /> {t("factory-loading.addRow")}
        </Button>
      )}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="rounded-md border overflow-hidden">
        {renderChevronRight()}
        {model.expanded && (
          <div className="overflow-x-auto">
            <div className="px-3 pt-2">{rules.controls}</div>
            {rules.noMatches && (
              <p className="px-3 py-2 text-sm text-muted-foreground">{t("factory-loading.noScheduledRowsMatch")}</p>
            )}
            <Table mobileLayout="cards" data-mobile-card-density="compact" className="text-xs">
              {renderTableHeader()}
              <TableBody>
                {model.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin inline me-2" />
                      {t("factory-loading.loading3")}
                    </TableCell>
                  </TableRow>
                ) : model.isError && model.activeRows.length === 0 && !model.adding ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-destructive">
                      {t("factory-loading.couldNotLoadScheduled")}
                      <Button size="sm" variant="outline" className="ms-3" onClick={() => void model.refetch()}>
                        {t("factory-loading.retry")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ) : model.activeRows.length === 0 && !model.adding ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                      {t("factory-loading.noActiveRowsClick")}
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {shown.map((row) =>
                      model.recordChanges.allowed && editing?.id === row.id ? (
                        <TableRow key={row.id} className="bg-muted/30">
                          <TableCell>
                            <Input
                              type="date"
                              value={editing.date}
                              onChange={(e) => model.setEditing({ ...editing, date: e.target.value })}
                              onKeyDown={model.handleEditKey}
                              {...editCell(t("factory-loading.date"))}
                              data-testid={`input-scheduled-date-${row.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              value={editing.shippingCompany}
                              onChange={(e) => model.setEditing({ ...editing, shippingCompany: e.target.value })}
                              onKeyDown={model.handleEditKey}
                              className="h-7 text-xs"
                              placeholder={t("factory-loading.eGMaersk")}
                              data-testid={`input-scheduled-company-${row.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <NumericInput
                              min="0"
                              value={editing.scheduledContainers}
                              onChange={(e) => model.setEditing({ ...editing, scheduledContainers: e.target.value })}
                              onKeyDown={model.handleEditKey}
                              {...editCell(t("factory-loading.scheduledContainers"))}
                              data-testid={`input-scheduled-count-${row.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              value={editing.note}
                              onChange={(e) => model.setEditing({ ...editing, note: e.target.value })}
                              onKeyDown={model.handleEditKey}
                              className="h-7 text-xs"
                              placeholder={t("factory-loading.optionalNote")}
                              data-testid={`input-scheduled-note-${row.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              value={editing.details}
                              onChange={(e) => model.setEditing({ ...editing, details: e.target.value })}
                              onKeyDown={model.handleEditKey}
                              className="h-7 text-xs"
                              placeholder={t("factory-loading.typeAnything")}
                              data-testid={`input-scheduled-details-${row.id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <Button
                                aria-label={t("factory-loading.save")}
                                size="icon"
                                variant="ghost"
                                onClick={() => model.saveMutation.mutate(editing)}
                                disabled={model.saveMutation.isPending}
                                data-testid={`button-scheduled-save-${row.id}`}
                              >
                                <Check className="h-3.5 w-3.5 text-success-soft-foreground" />
                              </Button>
                              <Button
                                aria-label={t("factory-loading.cancel")}
                                size="icon"
                                variant="ghost"
                                onClick={() => model.setEditing(null)}
                                data-testid={`button-scheduled-cancel-${row.id}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : (
                        <TableRow
                          key={row.id}
                          className={model.recordChanges.allowed ? "hover-elevate cursor-pointer" : undefined}
                          onClick={model.recordChanges.allowed ? () => model.startEdit(row) : undefined}
                          data-testid={`row-scheduled-${row.id}`}
                        >
                          <TableCell>{row.date}</TableCell>
                          <TableCell>{row.shippingCompany}</TableCell>
                          <TableCell>{row.scheduledContainers}</TableCell>
                          <TableCell className="text-muted-foreground">{row.note || "—"}</TableCell>
                          <TableCell className="text-muted-foreground">{row.details || "—"}</TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {model.recordChanges.allowed && (
                                <Button
                                  aria-label={t("factory-loading.delete")}
                                  size="icon"
                                  variant="ghost"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    model.deleteMutation.mutate(row.id);
                                  }}
                                  disabled={model.deleteMutation.isPending}
                                  data-testid={`button-scheduled-delete-${row.id}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    )}
                    {model.canAddRow && model.adding && (
                      <ScheduledContainersTableTableRow
                        addMutation={model.addMutation}
                        handleAddKey={model.handleAddKey}
                        newRow={model.newRow}
                        setAdding={model.setAdding}
                        setNewRow={model.setNewRow}
                      />
                    )}
                  </>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}

function ScheduledContainersSection({ model }: { model: ReturnType<typeof useScheduledContainersTableState> }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <button
      type="button"
      className="flex flex-1 items-center gap-2 text-start text-sm font-medium text-muted-foreground hover:text-foreground"
      onClick={() => model.setExpanded((value) => !value)}
      aria-expanded={model.expanded}
      data-testid="button-toggle-scheduled"
    >
      {model.expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
      <span>{t("factory-loading.scheduledContainers")}</span>
      <span className="text-xs text-muted-foreground">({model.activeRows.length})</span>
    </button>
  );
}

function renderTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="text-xs w-36">
          <FactoryLoadingMessage k="factory-loading.date" />
        </TableHead>
        <TableHead className="text-xs">
          <FactoryLoadingMessage k="factory-loading.shippingCompany" />
        </TableHead>
        <TableHead className="text-xs w-40">
          <FactoryLoadingMessage k="factory-loading.scheduledContainers" />
        </TableHead>
        <TableHead className="text-xs">
          <FactoryLoadingMessage k="factory-loading.note" />
        </TableHead>
        <TableHead className="text-xs">
          <FactoryLoadingMessage k="factory-loading.details" />
        </TableHead>
        <ActionsHead className="text-xs w-40" />
      </TableRow>
    </TableHeader>
  );
}
