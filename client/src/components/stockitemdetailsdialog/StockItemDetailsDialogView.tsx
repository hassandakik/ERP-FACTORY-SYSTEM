import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Package, Plus, Trash2 } from "lucide-react";
import {
  useStockItemDetailsDialogViewState,
  type StockItemDetailsDialogModel,
} from "./useStockItemDetailsDialogViewState";
import { StockItemDetailsDialogViewTabsContentSection } from "./StockItemDetailsDialogViewTabsContentSection";
import { StockItemDetailsDialogDetailsTab } from "./StockItemDetailsDialogDetailsTab";
import { StockItemDetailsDialogViewTabsContent } from "./StockItemDetailsDialogViewTabsContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { type ClientErrorLike } from "@/lib/clientError";

import { type UseMutationResult } from "@tanstack/react-query";

export function StockItemDetailsDialogView(props: { dialog: StockItemDetailsDialogModel }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const {
    codeAliases,
    createAliasMutation,
    deleteAliasMutation,
    deleteLocationPriceMutation,
    editedCategoryId,
    editedCode,
    editedName,
    editedStockGroupId,
    editedUom,
    editingLocationPriceId,
    handleAddAlias,
    handleDeleteAlias,
    handleEditDetails,
    handleSaveDetails,
    isEditingDetails,
    loadingAliases,
    loadingItem,
    loadingLocationPrices,
    loadingTransactions,
    locationPrices,
    locations,
    navigate,
    newAliasCode,
    newAliasDescription,
    newLocationId,
    newLocationPrice,
    onOpenChange,
    open,
    pendingDelete,
    setEditedCategoryId,
    setEditedCode,
    setEditedName,
    setEditedStockGroupId,
    setEditedUom,
    setEditingLocationPriceId,
    setIsEditingDetails,
    setNewAliasCode,
    setNewAliasDescription,
    setNewLocationId,
    setNewLocationPrice,
    setPendingDelete,
    stockCategories,
    stockGroups,
    stockItem,
    stockItemName,
    toast,
    transactions,
    updateItemMutation,
    upsertLocationPriceMutation,
  } = useStockItemDetailsDialogViewState(props);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="h-5 w-5" />
              {stockItemName}
            </DialogTitle>
          </DialogHeader>

          <Tabs defaultValue="details" className="w-full">
            <TabsList aria-label={t("stock-items.dialogSections")}>
              <TabsTrigger value="details" data-testid="tab-details">
                {t("stock-items.itemDetails")}
              </TabsTrigger>
              <TabsTrigger value="prices" data-testid="tab-location-prices">
                {t("stock-items.locationPrices")}
              </TabsTrigger>
              <TabsTrigger value="aliases" data-testid="tab-aliases">
                {t("stock-items.codeAliases")}
              </TabsTrigger>
              <TabsTrigger value="transactions" data-testid="tab-transactions">
                {t("stock-items.voucherHistory")}
              </TabsTrigger>
            </TabsList>

            <StockItemDetailsDialogDetailsTab
              editedCategoryId={editedCategoryId}
              editedCode={editedCode}
              editedName={editedName}
              editedStockGroupId={editedStockGroupId}
              editedUom={editedUom}
              handleEditDetails={handleEditDetails}
              handleSaveDetails={handleSaveDetails}
              isEditingDetails={isEditingDetails}
              loadingItem={loadingItem}
              setEditedCategoryId={setEditedCategoryId}
              setEditedCode={setEditedCode}
              setEditedName={setEditedName}
              setEditedStockGroupId={setEditedStockGroupId}
              setEditedUom={setEditedUom}
              setIsEditingDetails={setIsEditingDetails}
              stockCategories={stockCategories}
              stockGroups={stockGroups}
              stockItem={stockItem}
              updateItemMutation={updateItemMutation}
            />

            <StockItemDetailsDialogViewTabsContentSection
              deleteLocationPriceMutation={deleteLocationPriceMutation}
              editingLocationPriceId={editingLocationPriceId}
              loadingLocationPrices={loadingLocationPrices}
              locationPrices={locationPrices}
              locations={locations}
              newLocationId={newLocationId}
              newLocationPrice={newLocationPrice}
              setEditingLocationPriceId={setEditingLocationPriceId}
              setNewLocationId={setNewLocationId}
              setNewLocationPrice={setNewLocationPrice}
              toast={toast}
              upsertLocationPriceMutation={upsertLocationPriceMutation}
            />

            <TabsContent value="aliases" className="space-y-4 mt-4">
              <h3 className="text-lg font-semibold mb-4" data-testid="tab-aliases">
                {t("stock-items.codeAliases")}
              </h3>
              <div className="space-y-4">
                <Card className="p-4">
                  <h4 className="font-medium mb-3">{t("stock-items.addCodeAlias")}</h4>
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="aliasCode">{t("stock-items.aliasCode")}</Label>
                      <Input
                        id="aliasCode"
                        value={newAliasCode}
                        onChange={(e) => setNewAliasCode(e.target.value)}
                        placeholder={t("stock-items.enterAliasCode")}
                        data-testid="input-alias-code"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="aliasDescription">{t("stock-items.description")}</Label>
                      <Input
                        id="aliasDescription"
                        value={newAliasDescription}
                        onChange={(e) => setNewAliasDescription(e.target.value)}
                        placeholder={t("stock-items.optionalDescription")}
                        data-testid="input-alias-description"
                      />
                    </div>
                  </div>
                  <AddAliasSection handleAddAlias={handleAddAlias} createAliasMutation={createAliasMutation} />
                </Card>

                {loadingAliases ? (
                  <LoadingState className="py-4" />
                ) : codeAliases.length === 0 ? (
                  <EmptyState title={t("stock-items.noCodeAliasesAdded")} className="py-4" />
                ) : (
                  <div className="space-y-2">
                    {codeAliases.map((alias) => (
                      <Card key={alias.id} className="p-3 flex items-center justify-between">
                        <div className="flex-1">
                          <p className="text-sm font-mono font-medium">{alias.aliasCode}</p>
                          {alias.description && <p className="text-sm text-muted-foreground">{alias.description}</p>}
                        </div>
                        <Button
                          aria-label={t("stock-items.delete")}
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteAlias(alias.id)}
                          disabled={deleteAliasMutation.isPending}
                          data-testid={`button-delete-alias-${alias.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            <StockItemDetailsDialogViewTabsContent
              loadingTransactions={loadingTransactions}
              navigate={navigate}
              transactions={transactions}
            />
          </Tabs>
        </DialogContent>
      </Dialog>
      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null);
        }}
        onConfirm={() => {
          pendingDelete?.();
          setPendingDelete(null);
        }}
      />
    </>
  );
}

function AddAliasSection({
  handleAddAlias,
  createAliasMutation,
}: {
  handleAddAlias: () => void;
  createAliasMutation: UseMutationResult<
    unknown,
    ClientErrorLike,
    { aliasCode: string; description?: string },
    unknown
  >;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="flex justify-end mt-4">
      <Button
        onClick={handleAddAlias}
        size="sm"
        disabled={createAliasMutation.isPending}
        data-testid="button-add-alias"
      >
        <Plus className="h-4 w-4 me-2" />
        {t("stock-items.addAlias")}
      </Button>
    </div>
  );
}
