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
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { StockItem } from "@/pages/stockitems/types";

export function StockItemsViewSection1({
  selectedIds,
  setPendingCategoryId,
  setAssignCategoryDialogOpen,
  recordChanges,
  recordChangeReason,
  setDeleteDialogOpen,
  setCreateDialogOpen,
  setImportDialogOpen,
  refetchAllItems,
  setAdjustDialogOpen,
  exportToExcel,
  exportingStockItems,
  exportSalesHistory,
  setNewGradeName,
  setEditingGradeId,
  setManageGradesOpen,
  setNewCategoryName,
  setEditingCategoryId,
  setManageCategoriesOpen,
}: {
  selectedIds: number[];
  setPendingCategoryId: Dispatch<SetStateAction<string>>;
  setAssignCategoryDialogOpen: Dispatch<SetStateAction<boolean>>;
  recordChanges: ExistingRecordChangeAccess;
  recordChangeReason: string | undefined;
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
  setCreateDialogOpen: Dispatch<SetStateAction<boolean>>;
  setImportDialogOpen: Dispatch<SetStateAction<boolean>>;
  refetchAllItems: (options?: RefetchOptions) => Promise<QueryObserverResult<StockItem[], Error>>;
  setAdjustDialogOpen: Dispatch<SetStateAction<boolean>>;
  exportToExcel: () => Promise<void>;
  exportingStockItems: boolean;
  exportSalesHistory: () => Promise<void>;
  setNewGradeName: Dispatch<SetStateAction<string>>;
  setEditingGradeId: Dispatch<SetStateAction<number | null>>;
  setManageGradesOpen: Dispatch<SetStateAction<boolean>>;
  setNewCategoryName: Dispatch<SetStateAction<string>>;
  setEditingCategoryId: Dispatch<SetStateAction<number | null>>;
  setManageCategoriesOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <PageHeader
      title="Stock Items"
      subtitle="Manage all stock items in your company"
      icon={<Package className="h-5 w-5" aria-hidden="true" />}
    >
      {selectedIds.length > 0 && (
        <>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => {
              setPendingCategoryId("");
              setAssignCategoryDialogOpen(true);
            }}
            disabled={!recordChanges.allowed}
            title={recordChangeReason}
            aria-label={recordChanges.reason ?? "Assign category"}
            data-testid="button-assign-category"
          >
            <Package className="h-4 w-4" />
            <span className="hidden sm:inline">Assign Category</span>
            <span className="sm:hidden">Category</span>
            <Badge variant="secondary" className="ml-1">
              {selectedIds.length}
            </Badge>
          </Button>
          <Button
            variant="destructive"
            className="gap-2"
            onClick={() => setDeleteDialogOpen(true)}
            disabled={!recordChanges.allowed}
            title={recordChangeReason}
            aria-label={recordChanges.reason ?? `Delete ${selectedIds.length}`}
            data-testid="button-delete-selected"
          >
            <Trash2 className="h-4 w-4" />
            Delete {selectedIds.length}
          </Button>
        </>
      )}
      <Button
        className="stock-items-add-button gap-2"
        onClick={() => setCreateDialogOpen(true)}
        data-testid="button-add-item"
      >
        <Plus className="h-4 w-4" />
        Add Item
      </Button>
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
              onClick={() => setImportDialogOpen(true)}
              disabled={!recordChanges.allowed}
              title={recordChangeReason}
              data-testid="menu-import"
            >
              <FileSpreadsheet className="h-4 w-4 mr-2" />
              Import
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              void refetchAllItems();
              setAdjustDialogOpen(true);
            }}
            disabled={!recordChanges.allowed}
            title={recordChangeReason}
            data-testid="menu-adjust-stock"
          >
            <Edit className="h-4 w-4 mr-2" />
            Adjust Stock
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportToExcel} disabled={exportingStockItems} data-testid="menu-export">
            <Download className="h-4 w-4 mr-2" />
            {exportingStockItems ? "Exporting all matching items..." : "Export Stock Items"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={exportSalesHistory} data-testid="menu-export-sales-history">
            <Download className="h-4 w-4 mr-2" />
            Export Sales History
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              setNewGradeName("");
              setEditingGradeId(null);
              setManageGradesOpen(true);
            }}
            disabled={!recordChanges.allowed}
            title={recordChangeReason}
            data-testid="menu-manage-grades"
          >
            <Tag className="h-4 w-4 mr-2" />
            Manage Grades
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setNewCategoryName("");
              setEditingCategoryId(null);
              setManageCategoriesOpen(true);
            }}
            disabled={!recordChanges.allowed}
            title={recordChangeReason}
            data-testid="menu-manage-categories"
          >
            <Layers className="h-4 w-4 mr-2" />
            Manage Categories
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </PageHeader>
  );
}
