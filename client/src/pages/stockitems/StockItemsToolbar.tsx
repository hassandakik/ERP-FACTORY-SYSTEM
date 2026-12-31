import { API } from "@/lib/api/endpoints";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl } from "@/lib/exportFile";
// Extracted from ./StockItemsView.tsx
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageHeader } from "@/components/PageHeader";
import { QUIET_HEADER_CLASS } from "@/components/pageLook";
import {
  ChevronDown,
  Download,
  Edit,
  FileSpreadsheet,
  Layers,
  Package,
  Plus,
  Settings,
  Tag,
  Trash2,
} from "lucide-react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { StockItemsExports, StockItemsToolbarActions } from "./stockItemsFeatureTypes";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

function SelectionActions({
  selectedCount,
  recordChanges,
  actions,
}: {
  selectedCount: number;
  recordChanges: ExistingRecordChangeAccess;
  actions: StockItemsToolbarActions;
}) {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  const recordChangeReason = recordChanges.reason ?? undefined;
  return (
    <>
      <Button
        variant="outline"
        className="gap-2"
        onClick={actions.openAssignCategory}
        disabled={!recordChanges.allowed || actions.pilot !== undefined}
        title={recordChangeReason}
        aria-label={recordChanges.reason ?? t("stock-items.assignCategory2")}
        data-testid="button-assign-category"
      >
        <Package className="h-4 w-4" />
        <span className="hidden sm:inline">{t("stock-items.assignCategory")}</span>
        <span className="sm:hidden">{t("stock-items.category")}</span>
        <Badge variant="secondary" className="ms-1">
          {selectedCount}
        </Badge>
      </Button>
      <Button
        variant="destructive"
        className="gap-2"
        onClick={actions.openDelete}
        disabled={
          !recordChanges.allowed || (actions.pilot !== undefined && (!actions.pilot.delete || selectedCount !== 1))
        }
        title={recordChangeReason ?? (actions.pilot ? t("stock-items.selectOneItemWith") : undefined)}
        aria-label={recordChanges.reason ?? t("stock-items.delete2", { selectedCount })}
        data-testid="button-delete-selected"
      >
        <Trash2 className="h-4 w-4" />
        {tNode("stock-items.delete2", { selectedCount })}
      </Button>
    </>
  );
}

export function StockItemsToolbar({
  selectedCount,
  recordChanges,
  actions,
  exports,
}: {
  selectedCount: number;
  recordChanges: ExistingRecordChangeAccess;
  actions: StockItemsToolbarActions;
  exports: StockItemsExports;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className={QUIET_HEADER_CLASS}>
      <PageHeader title={t("stock-items.stockItems")} subtitle={t("stock-items.manageAllStockItems")}>
        {selectedCount > 0 && (
          <SelectionActions selectedCount={selectedCount} recordChanges={recordChanges} actions={actions} />
        )}
        <Button
          className="gap-2"
          onClick={actions.openCreate}
          disabled={actions.pilot?.create === false}
          data-testid="button-add-item"
        >
          <Plus className="h-4 w-4" />
          {t("stock-items.addItem")}
        </Button>
        <StockItemsManageMenu recordChanges={recordChanges} actions={actions} exports={exports} />
      </PageHeader>
    </div>
  );
}

function StockTemplateDownload({ allowed }: { allowed: boolean }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { toast } = useToast();
  const download = async () => {
    try {
      await downloadFromUrl(API.stockItems.gradeCategoryTemplate.path, {
        fileName: "grade-category-template.xlsx",
      });
    } catch (error) {
      toast({
        title: t("stock-items.exportFailed"),
        description: error instanceof Error ? error.message : t("stock-items.unableToExport"),
        variant: "destructive",
      });
    }
  };
  return (
    <DropdownMenuItem disabled={!allowed} onClick={voidAsync(download)}>
      <Download className="h-4 w-4 me-2" /> {t("stock-items.gradeCategoryTemplate")}
    </DropdownMenuItem>
  );
}

function StockItemsManageMenu({
  recordChanges,
  actions,
  exports,
}: {
  recordChanges: ExistingRecordChangeAccess;
  actions: StockItemsToolbarActions;
  exports: StockItemsExports;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const recordChangeReason = recordChanges.reason ?? undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="gap-2" data-testid="button-manage-dropdown">
          <Settings className="h-4 w-4" />
          {t("stock-items.manage")}
          <ChevronDown className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* Create Only cannot import; View Only sees it disabled. */}
        {!recordChanges.isCreateOnly && (
          <DropdownMenuItem
            onClick={actions.openImport}
            disabled={!recordChanges.allowed || actions.pilot !== undefined}
            title={recordChangeReason}
            data-testid="menu-import"
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {t("stock-items.import")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={actions.openAdjust}
          disabled={!recordChanges.allowed || actions.pilot !== undefined}
          title={recordChangeReason}
          data-testid="menu-adjust-stock"
        >
          <Edit className="h-4 w-4 me-2" />
          {t("stock-items.adjustStock")}
        </DropdownMenuItem>
        <StockExportMenuItems actions={actions} exports={exports} />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={actions.openManageGrades}
          disabled={!recordChanges.allowed || actions.pilot !== undefined}
          title={recordChangeReason}
          data-testid="menu-manage-grades"
        >
          <Tag className="h-4 w-4 me-2" />
          {t("stock-items.manageGrades")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={actions.openManageCategories}
          disabled={!recordChanges.allowed || actions.pilot !== undefined}
          title={recordChangeReason}
          data-testid="menu-manage-categories"
        >
          <Layers className="h-4 w-4 me-2" />
          {t("stock-items.manageCategories")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StockExportMenuItems({ actions, exports }: { actions: StockItemsToolbarActions; exports: StockItemsExports }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <>
      <DropdownMenuItem
        onClick={voidAsync(exports.exportStockItems)}
        disabled={exports.exporting || actions.pilot !== undefined}
        data-testid="menu-export"
      >
        <Download className="h-4 w-4 me-2" />
        {exports.exporting ? t("stock-items.exportingAllMatchingItems") : t("stock-items.exportStockItems")}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={voidAsync(exports.exportSalesHistory)}
        disabled={actions.pilot !== undefined}
        data-testid="menu-export-sales-history"
      >
        <Download className="h-4 w-4 me-2" />
        {t("stock-items.exportSalesHistory")}
      </DropdownMenuItem>
      {actions.pilot && <StockTemplateDownload allowed={actions.pilot.template} />}
    </>
  );
}
