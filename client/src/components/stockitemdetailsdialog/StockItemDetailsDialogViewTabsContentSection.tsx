// Extracted from ./StockItemDetailsDialogView.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TabsContent } from "@/components/ui/tabs";
import { Edit, Plus, Trash2 } from "lucide-react";
import { useStockItemDetailsDialogViewState } from "./useStockItemDetailsDialogViewState";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

export function StockItemDetailsDialogViewTabsContentSection({
  deleteLocationPriceMutation,
  editingLocationPriceId,
  loadingLocationPrices,
  locationPrices,
  locations,
  newLocationId,
  newLocationPrice,
  setEditingLocationPriceId,
  setNewLocationId,
  setNewLocationPrice,
  toast,
  upsertLocationPriceMutation,
}: Pick<
  ReturnType<typeof useStockItemDetailsDialogViewState>,
  | "deleteLocationPriceMutation"
  | "editingLocationPriceId"
  | "loadingLocationPrices"
  | "locationPrices"
  | "locations"
  | "newLocationId"
  | "newLocationPrice"
  | "setEditingLocationPriceId"
  | "setNewLocationId"
  | "setNewLocationPrice"
  | "toast"
  | "upsertLocationPriceMutation"
>) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <TabsContent value="prices" className="space-y-4 mt-4">
      <h3 className="text-lg font-semibold mb-4" data-testid="tab-location-prices">
        {t("stock-items.locationPrices")}
      </h3>
      <div className="space-y-4">
        <Card className="p-4">
          <h4 className="font-medium mb-3">{t("stock-items.addLocationPrice")}</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="locationSelect">{t("stock-items.location")}</Label>
              <Select value={newLocationId} onValueChange={setNewLocationId}>
                <SelectTrigger aria-label={t("stock-items.location2")} data-testid="select-location-price">
                  <SelectValue placeholder={t("stock-items.selectLocation")} />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id.toString()}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="locationPrice">{t("stock-items.sellingPrice2")}</Label>
              <NumericInput
                id="locationPrice"
                step="0.01"
                value={newLocationPrice}
                onChange={(e) => setNewLocationPrice(e.target.value)}
                placeholder="0.00"
                data-testid="input-location-price"
              />
            </div>
          </div>
          <div className="flex justify-end mt-4">
            <Button
              onClick={() => {
                if (!newLocationId || !newLocationPrice) {
                  toast({
                    title: t("stock-items.missingInformation"),
                    description: t("stock-items.pleaseFillInAll"),
                    variant: "destructive",
                  });
                  return;
                }
                upsertLocationPriceMutation.mutate({
                  locationId: parseInt(newLocationId),
                  sellingPrice: newLocationPrice,
                });
              }}
              disabled={upsertLocationPriceMutation.isPending}
              size="sm"
              data-testid="button-add-location-price"
            >
              <Plus className="h-4 w-4 me-2" />
              {t("stock-items.addPrice")}
            </Button>
          </div>
        </Card>

        {loadingLocationPrices ? (
          <LoadingState className="py-4" />
        ) : locationPrices.length === 0 ? (
          <EmptyState title={t("stock-items.noLocationPricesAdded")} className="py-4" />
        ) : (
          <div className="space-y-2">
            {locationPrices.map((price) => (
              <Card key={price.id} className="p-3 flex items-center justify-between">
                {editingLocationPriceId === price.id ? (
                  <>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{price.locationName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        step="0.01"
                        value={newLocationPrice}
                        onChange={(e) => setNewLocationPrice(e.target.value)}
                        className="w-24"
                        data-testid="input-edit-location-price"
                      />
                      <Button
                        size="sm"
                        onClick={() => {
                          if (!newLocationPrice) {
                            toast({
                              title: t("stock-items.missingInformation"),
                              description: t("stock-items.pleaseEnterAPrice"),
                              variant: "destructive",
                            });
                            return;
                          }
                          upsertLocationPriceMutation.mutate({
                            locationId: price.locationId,
                            sellingPrice: newLocationPrice,
                          });
                        }}
                        disabled={upsertLocationPriceMutation.isPending}
                        data-testid="button-save-location-price"
                      >
                        {t("stock-items.save")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingLocationPriceId(null);
                          setNewLocationPrice("");
                        }}
                        data-testid="button-cancel-location-price"
                      >
                        {t("stock-items.cancel")}
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex-1">
                      <p className="text-sm font-medium">{price.locationName}</p>
                      <p className="text-sm text-muted-foreground">{price.sellingPrice}</p>
                    </div>
                    <LocationPriceActions
                      deleteLocationPriceMutation={deleteLocationPriceMutation}
                      price={price}
                      setEditingLocationPriceId={setEditingLocationPriceId}
                      setNewLocationPrice={setNewLocationPrice}
                    />
                  </>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    </TabsContent>
  );
}

function LocationPriceActions({
  deleteLocationPriceMutation,
  price,
  setEditingLocationPriceId,
  setNewLocationPrice,
}: {
  deleteLocationPriceMutation: ReturnType<typeof useStockItemDetailsDialogViewState>["deleteLocationPriceMutation"];
  price: ReturnType<typeof useStockItemDetailsDialogViewState>["locationPrices"][number];
  setEditingLocationPriceId: React.Dispatch<React.SetStateAction<number | null>>;
  setNewLocationPrice: React.Dispatch<React.SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="flex items-center gap-2">
      <Button
        aria-label={t("stock-items.edit")}
        size="sm"
        variant="ghost"
        onClick={() => {
          setEditingLocationPriceId(price.id);
          setNewLocationPrice(price.sellingPrice);
        }}
        data-testid={`button-edit-location-price-${price.id}`}
      >
        <Edit className="h-4 w-4" />
      </Button>
      <Button
        aria-label={t("stock-items.delete")}
        size="sm"
        variant="ghost"
        onClick={voidAsync(async () => {
          if (await confirmDestructive(t("stock-items.delete"))) deleteLocationPriceMutation.mutate(price.id);
        })}
        disabled={deleteLocationPriceMutation.isPending}
        data-testid={`button-delete-location-price-${price.id}`}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}
