import { CombinedImportDialog } from "@/components/CombinedImportDialog";
import { StockItemCreateDialog } from "@/components/StockItemCreateDialog";
import { StockItemDetailsDialog } from "@/components/StockItemDetailsDialog";
import { StockItemEditDialog } from "@/components/StockItemEditDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MinusCircle, PlusCircle } from "lucide-react";

import type { useStockItems } from "./useStockItems";
import { ManageGradesDialog } from "./ManageGradesDialog";
import { ManageCategoriesDialog } from "./ManageCategoriesDialog";

type StockItemsModel = ReturnType<typeof useStockItems>;

export function StockItemsDialogs({ stockItems }: { stockItems: StockItemsModel }) {
  const {
    selectedStockItemId,
    selectedStockItemName,
    detailsDialogOpen,
    setDetailsDialogOpen,
    editDialogOpen,
    setEditDialogOpen,
    editStockItemId,
    createDialogOpen,
    setCreateDialogOpen,
    selectedIds,
    deleteDialogOpen,
    setDeleteDialogOpen,
    importDialogOpen,
    setImportDialogOpen,
    assignCategoryDialogOpen,
    setAssignCategoryDialogOpen,
    pendingCategoryId,
    setPendingCategoryId,
    adjustDialogOpen,
    setAdjustDialogOpen,
    adjustStockItemId,
    setAdjustStockItemId,
    adjustLocationId,
    setAdjustLocationId,
    adjustQuantity,
    setAdjustQuantity,
    adjustType,
    setAdjustType,
    manageGradesOpen,
    setManageGradesOpen,
    newGradeName,
    setNewGradeName,
    editingGradeId,
    setEditingGradeId,
    editingGradeName,
    setEditingGradeName,
    manageCategoriesOpen,
    setManageCategoriesOpen,
    newCategoryName,
    setNewCategoryName,
    editingCategoryId,
    setEditingCategoryId,
    editingCategoryName,
    setEditingCategoryName,
    allStockItems,
    stockGrades,
    stockCategories,
    locations,
    deleteMutation,
    adjustStockMutation,
    assignCategoryMutation,
    createGradeMutation,
    updateGradeMutation,
    deleteGradeMutation,
    createCategoryMutation,
    updateCategoryMutation,
    deleteCategoryMutation,
    handleAdjustStock,
  } = stockItems;

  return (
    <>
      <StockItemDetailsDialog
        open={detailsDialogOpen && !!selectedStockItemId}
        onOpenChange={setDetailsDialogOpen}
        stockItemId={selectedStockItemId ?? 0}
        stockItemName={selectedStockItemName}
      />
      <StockItemEditDialog open={editDialogOpen} onOpenChange={setEditDialogOpen} stockItemId={editStockItemId} />
      <StockItemCreateDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      <CombinedImportDialog open={importDialogOpen} onOpenChange={setImportDialogOpen} />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent data-testid="dialog-confirm-delete">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete {selectedIds.length} stock {selectedIds.length === 1 ? "item" : "items"}?
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                deleteMutation.mutate(selectedIds);
                setDeleteDialogOpen(false);
              }}
              className="bg-destructive hover:bg-destructive/90"
              data-testid="button-confirm-delete"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={assignCategoryDialogOpen} onOpenChange={setAssignCategoryDialogOpen}>
        <DialogContent data-testid="dialog-assign-category">
          <DialogHeader>
            <DialogTitle>Assign Category</DialogTitle>
            <DialogDescription>
              Choose a category to assign to the {selectedIds.length} selected{" "}
              {selectedIds.length === 1 ? "item" : "items"}.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label className="mb-2 block">Category</Label>
            <Select value={pendingCategoryId} onValueChange={setPendingCategoryId}>
              <SelectTrigger aria-label="Category" data-testid="select-assign-category">
                <SelectValue placeholder="Select a category..." />
              </SelectTrigger>
              <SelectContent>
                {stockCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id.toString()}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAssignCategoryDialogOpen(false)}
              data-testid="button-cancel-assign-category"
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                const categoryId = pendingCategoryId === "" ? null : parseInt(pendingCategoryId);
                assignCategoryMutation.mutate({ ids: selectedIds, categoryId });
              }}
              disabled={pendingCategoryId === "" || assignCategoryMutation.isPending}
              data-testid="button-confirm-assign-category"
            >
              {assignCategoryMutation.isPending ? "Saving..." : "Assign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={adjustDialogOpen} onOpenChange={setAdjustDialogOpen}>
        <DialogContent data-testid="dialog-adjust-stock">
          <DialogHeader>
            <DialogTitle>Adjust Stock Manually</DialogTitle>
            <DialogDescription>Add or subtract quantity from a stock item at a specific location</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Stock Item</Label>
              <Select value={adjustStockItemId} onValueChange={setAdjustStockItemId}>
                <SelectTrigger aria-label="Stock Item" data-testid="select-adjust-stock-item">
                  <SelectValue placeholder="Select stock item..." />
                </SelectTrigger>
                <SelectContent>
                  {allStockItems.map((item) => (
                    <SelectItem key={item.id} value={item.id.toString()}>
                      {item.code} - {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Location</Label>
              <Select value={adjustLocationId} onValueChange={setAdjustLocationId}>
                <SelectTrigger aria-label="Location" data-testid="select-adjust-location">
                  <SelectValue placeholder="Select location..." />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((location) => (
                    <SelectItem key={location.id} value={location.id.toString()}>
                      {location.code} - {location.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Adjustment Type</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={adjustType === "add" ? "default" : "outline"}
                  className="flex-1 gap-2"
                  onClick={() => setAdjustType("add")}
                  data-testid="button-adjust-add"
                >
                  <PlusCircle className="h-4 w-4" /> Add (+)
                </Button>
                <Button
                  type="button"
                  variant={adjustType === "subtract" ? "destructive" : "outline"}
                  className="flex-1 gap-2"
                  onClick={() => setAdjustType("subtract")}
                  data-testid="button-adjust-subtract"
                >
                  <MinusCircle className="h-4 w-4" /> Subtract (-)
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Quantity</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={adjustQuantity}
                onChange={(event) => setAdjustQuantity(event.target.value)}
                placeholder="Enter quantity..."
                data-testid="input-adjust-quantity"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjustDialogOpen(false)} data-testid="button-adjust-cancel">
              Cancel
            </Button>
            <Button
              onClick={handleAdjustStock}
              disabled={adjustStockMutation.isPending}
              data-testid="button-adjust-confirm"
            >
              {adjustStockMutation.isPending ? "Adjusting..." : `${adjustType === "add" ? "Add" : "Subtract"} Stock`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ManageGradesDialog
        manageGradesOpen={manageGradesOpen}
        setManageGradesOpen={setManageGradesOpen}
        stockGrades={stockGrades}
        editingGradeId={editingGradeId}
        editingGradeName={editingGradeName}
        setEditingGradeName={setEditingGradeName}
        updateGradeMutation={updateGradeMutation}
        setEditingGradeId={setEditingGradeId}
        deleteGradeMutation={deleteGradeMutation}
        newGradeName={newGradeName}
        setNewGradeName={setNewGradeName}
        createGradeMutation={createGradeMutation}
      />

      <ManageCategoriesDialog
        manageCategoriesOpen={manageCategoriesOpen}
        setManageCategoriesOpen={setManageCategoriesOpen}
        stockCategories={stockCategories}
        editingCategoryId={editingCategoryId}
        editingCategoryName={editingCategoryName}
        setEditingCategoryName={setEditingCategoryName}
        updateCategoryMutation={updateCategoryMutation}
        setEditingCategoryId={setEditingCategoryId}
        deleteCategoryMutation={deleteCategoryMutation}
        newCategoryName={newCategoryName}
        setNewCategoryName={setNewCategoryName}
        createCategoryMutation={createCategoryMutation}
      />
    </>
  );
}
