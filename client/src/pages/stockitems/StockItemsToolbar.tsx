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

function SelectionActions({
  selectedCount,
  recordChanges,
  actions,
}: {
  selectedCount: number;
  recordChanges: ExistingRecordChangeAccess;
  actions: StockItemsToolbarActions;
}) {
  const recordChangeReason = recordChanges.reason ?? undefined;
  return (
    <>
      <Button
        variant="outline"
        className="gap-2"
        onClick={actions.openAssignCategory}
        disabled={!recordChanges.allowed || actions.pilot !== undefined}
        title={recordChangeReason}
        aria-label={recordChanges.reason ?? "Assign category"}
        data-testid="button-assign-category"
      >
        <Package className="h-4 w-4" />
        <span className="hidden sm:inline">Assign Category</span>
        <span className="sm:hidden">Category</span>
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
        title={recordChangeReason ?? (actions.pilot ? "Select one item with verified delete permission" : undefined)}
        aria-label={recordChanges.reason ?? `Delete ${selectedCount}`}
        data-testid="button-delete-selected"
      >
        <Trash2 className="h-4 w-4" />
        Delete {selectedCount}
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
  return (
    <PageHeader
      title="Stock Items"
      subtitle="Manage all stock items in your company"
      icon={<Package className="h-5 w-5" aria-hidden="true" />}
    >
      {selectedCount > 0 && (
        <SelectionActions selectedCount={selectedCount} recordChanges={recordChanges} actions={actions} />
      )}
      <Button
        className="stock-items-add-button gap-2"
        onClick={actions.openCreate}
        disabled={actions.pilot?.create === false}
        data-testid="button-add-item"
      >
        <Plus className="h-4 w-4" />
        Add Item
      </Button>
      <StockItemsManageMenu recordChanges={recordChanges} actions={actions} exports={exports} />
    </PageHeader>
  );
}

function StockTemplateDownload({ allowed }: { allowed: boolean }) {
  const { toast } = useToast();
  const download = async () => {
    try {
      await downloadFromUrl(API.stockItems.gradeCategoryTemplate.path, {
        fileName: "grade-category-template.xlsx",
      });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : "Unable to export",
        variant: "destructive",
      });
    }
  };
  return (
    <DropdownMenuItem disabled={!allowed} onClick={voidAsync(download)}>
      <Download className="h-4 w-4 me-2" /> Grade/category template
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
  const recordChangeReason = recordChanges.reason ?? undefined;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="stock-items-manage-button gap-2" data-testid="button-manage-dropdown">
          <Settings className="h-4 w-4" />
          Manage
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
            Import
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={actions.openAdjust}
          disabled={!recordChanges.allowed || actions.pilot !== undefined}
          title={recordChangeReason}
          data-testid="menu-adjust-stock"
        >
          <Edit className="h-4 w-4 me-2" />
          Adjust Stock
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
          Manage Grades
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={actions.openManageCategories}
          disabled={!recordChanges.allowed || actions.pilot !== undefined}
          title={recordChangeReason}
          data-testid="menu-manage-categories"
        >
          <Layers className="h-4 w-4 me-2" />
          Manage Categories
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StockExportMenuItems({ actions, exports }: { actions: StockItemsToolbarActions; exports: StockItemsExports }) {
  return (
    <>
      <DropdownMenuItem
        onClick={voidAsync(exports.exportStockItems)}
        disabled={exports.exporting || actions.pilot !== undefined}
        data-testid="menu-export"
      >
        <Download className="h-4 w-4 me-2" />
        {exports.exporting ? "Exporting all matching items..." : "Export Stock Items"}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={voidAsync(exports.exportSalesHistory)}
        disabled={actions.pilot !== undefined}
        data-testid="menu-export-sales-history"
      >
        <Download className="h-4 w-4 me-2" />
        Export Sales History
      </DropdownMenuItem>
      {actions.pilot && <StockTemplateDownload allowed={actions.pilot.template} />}
    </>
  );
}
