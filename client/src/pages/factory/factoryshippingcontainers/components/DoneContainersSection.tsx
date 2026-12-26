import { ErrorText } from "@/components/error-help/ErrorText";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatTrackingDay } from "@/lib/format/dates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";

import { DataTable } from "@/components/ui/data-table";

import { ChevronDown, ChevronRight, Eye, RotateCcw, Trash2 } from "lucide-react";

import type { ShippingRow } from "../types";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { completedShippingColumns } from "../shippingColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

interface DoneContainersSectionProps {
  expanded: boolean;
  onToggleExpanded: () => void;
  done: ShippingRow[];
  completeRows?: readonly ShippingRow[];
  loading?: boolean;
  loadError?: boolean;
  doneTotal: number;
  doneTotalPages: number;
  donePage: number;
  onDonePage: (update: (page: number) => number) => void;
  restorePending: boolean;
  onView: (id: number) => void;
  onRestore: (id: number) => void;
  onDelete: (id: number) => void;
}

/** Collapsible "Done / Hidden Containers" list with its own server-side pagination. */
const deleteDoneButton = (id: number) => ({
  "aria-label": factoryLoadingText("factory-loading.delete"),
  "data-testid": `button-delete-done-${id}`,
});

const INVOICE_NUMBER_TO_DONE_BY_COLUMNS: DataTableColumn<ShippingRow>[] = [
  {
    id: "invoiceNumber",
    header: <FactoryLoadingMessage k="factory-loading.invoice2" />,
    className: "font-mono",
    cell: (r) => r.invoiceNumber,
  },
  { id: "client", header: <FactoryLoadingMessage k="factory-loading.client" />, cell: (r) => r.clientName || "—" },
  {
    id: "containerNumber",
    header: <FactoryLoadingMessage k="factory-loading.container3" />,
    className: "font-mono",
    cell: (r) => r.containerNumber || "—",
  },
  {
    id: "destination",
    header: <FactoryLoadingMessage k="factory-loading.destination" />,
    cell: (r) => r.destination || "—",
  },
  {
    id: "doneDate",
    header: <FactoryLoadingMessage k="factory-loading.doneDate" />,
    className: "whitespace-nowrap",
    cell: (r) => formatTrackingDay(r.doneAt),
  },
  {
    id: "waSent",
    header: <FactoryLoadingMessage k="factory-loading.waSent" />,
    className: "whitespace-nowrap",
    cell: (r) => {
      return r.whatsappSentAt ? (
        <span className="text-success-soft-foreground">{formatTrackingDay(r.whatsappSentAt)}</span>
      ) : (
        <span className="text-muted-foreground italic">—</span>
      );
    },
  },
  { id: "doneBy", header: <FactoryLoadingMessage k="factory-loading.doneBy" />, cell: (r) => r.doneBy || "—" },
];

export function DoneContainersSection(props: DoneContainersSectionProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { loading = false, loadError = false } = props;
  const selectedCompany = useOptionalCompany()?.selectedCompany;
  const rules = useToolbarColumnRules(
    props.expanded && !loading && props.completeRows ? props.completeRows : [],
    completedShippingColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, !!props.completeRows]),
    "shipping-done",
    t("factory-loading.completedContainerFilters"),
    () => props.onDonePage(() => 1)
  );
  const total = props.completeRows ? rules.filteredRows.length : props.doneTotal;
  const pages = props.completeRows ? Math.max(1, Math.ceil(total / 100)) : props.doneTotalPages;
  const page = Math.min(props.donePage, Math.max(1, pages));
  const shown = props.completeRows ? rules.filteredRows.slice((page - 1) * 100, page * 100) : props.done;
  function renderCompletedContainers() {
    return (
      props.expanded &&
      (loading ? (
        <p className="p-4 text-sm text-muted-foreground">{t("factory-loading.loadingCompletedContainers")}</p>
      ) : loadError ? (
        <ErrorText role="alert" className="p-4 text-sm text-destructive">
          {t("factory-loading.completedContainersCouldNot")}
        </ErrorText>
      ) : shown.length === 0 ? (
        <EmptyState
          title={
            rules.active ? t("factory-loading.noCompletedContainersMatch") : t("factory-loading.noDoneContainersYet")
          }
          className="min-h-0 rounded-none border-0 px-4 py-6"
        />
      ) : (
        <div>
          <div className="overflow-x-auto">
            <DataTable
              columns={[
                ...INVOICE_NUMBER_TO_DONE_BY_COLUMNS,
                {
                  id: "actions",
                  header: "",
                  label: t("factory-loading.actions"),
                  headerClassName: "w-28",
                  phone: "actions",
                  cell: (r) => (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => props.onView(r.id)}
                        data-testid={`button-view-done-${r.id}`}
                      >
                        <Eye className="h-3.5 w-3.5 me-1" /> {t("factory-loading.view")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={props.restorePending}
                        onClick={() => props.onRestore(r.id)}
                        data-testid={`button-restore-${r.id}`}
                      >
                        <RotateCcw className="h-3.5 w-3.5 me-1" /> {t("factory-loading.restore")}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => props.onDelete(r.id)}
                        {...deleteDoneButton(r.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={shown}
              rowKey={(r) => r.id}
              rowProps={(r) => ({ className: "opacity-70", "data-testid": `row-done-${r.id}` })}
            />
          </div>
          {pages > 1 && <DoneContainersPager page={page} pages={pages} total={total} onDonePage={props.onDonePage} />}
        </div>
      ))
    );
  }
  return (
    <div className="shipping-subsection">
      <button
        className="shipping-done-toggle w-full flex items-center justify-between px-4 py-3 text-sm font-medium"
        onClick={props.onToggleExpanded}
        data-testid="button-toggle-done"
      >
        <span className="flex items-center gap-2">
          {props.expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
          {t("factory-loading.doneHiddenContainers")}
          <Badge variant="outline" className="text-xs">
            {props.doneTotal}
          </Badge>
        </span>
        <span className="text-xs">{t("factory-loading.collapseToKeepWorkspace")}</span>
      </button>

      {props.expanded && !loading && !props.completeRows && !loadError && (
        <p className="px-4 py-2 text-xs text-muted-foreground">{t("factory-loading.fullHistoryNotConfirmed")}</p>
      )}
      {props.expanded && rules.controls}
      {renderCompletedContainers()}
    </div>
  );
}

function DoneContainersPager({
  page,
  pages,
  total,
  onDonePage,
}: {
  page: number;
  pages: number;
  total: number;
  onDonePage: DoneContainersSectionProps["onDonePage"];
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
      <span>{tNode("factory-loading.pageOfCompletedContainers", { page, pages, total })}</span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={page <= 1}
          onClick={() => onDonePage(() => Math.max(1, page - 1))}
          data-testid="button-done-prev-page"
        >
          {t("factory-loading.previous")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={page >= pages}
          onClick={() => onDonePage(() => Math.min(pages, page + 1))}
          data-testid="button-done-next-page"
        >
          {t("factory-loading.next")}
        </Button>
      </div>
    </div>
  );
}
