import type { Location } from "./retailInventoryTypes";
import { RetailOnlineOrdersButton } from "./RetailOnlineOrdersButton";
import { ShareRetailCatalog } from "./ShareRetailCatalog";
import { useState } from "react";
import { ArrowLeft, Boxes, Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProductEditor } from "./RetailProductEditor";
import { useRetailInventoryState } from "./useRetailInventoryState";
import { RetailStockByColorSizeCard } from "./RetailStockByColorSizeCard";
import { RetailInventoryOverview } from "./RetailInventoryOverview";
import { RetailInventoryFilters } from "./RetailInventoryFilters";
import { RetailInventoryCatalog } from "./RetailInventoryCatalog";
import { RetailSackHistoryButton } from "./RetailSackHistoryButton";
import { RetailSackManagementButton } from "./RetailSackManagement";
import { RetailSackLocationInventory } from "./RetailSackLocationInventory";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export default function RetailInventory() {
  const { t } = useModuleTranslation(retailCatalog);

  const state = useRetailInventoryState();
  const [sackView, setSackView] = useState<{ companyId: number; location: string; reference: string } | null>(null);
  const canViewSacks = useSackOperatorAccess(state.companyKey).intake;
  const activeSackView = canViewSacks && sackView?.companyId === state.companyKey ? sackView : null;
  const openSackView = () =>
    setSackView({
      companyId: state.companyKey,
      location: state.locationId,
      reference: state.receiptFilters?.sack ?? "",
    });
  const [view, setView] = useState<"grid" | "table">("grid");
  const {
    retailEnabled,
    detailMatch,
    locations,
    editorOpen,
    setEditorOpen,
    editingProduct,
    brands,
    bulkBar,
    actionDialogs,
  } = state;

  if (!retailEnabled) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="p-6">{t("retail.retailInventory.retailInventoryIsOnlyAvailableWhen")}</CardContent>
        </Card>
      </div>
    );
  }

  if (detailMatch) return <InventoryDetail state={state} />;
  return (
    <div className="w-full min-w-0 space-y-4 p-3 pb-28 sm:p-5 sm:pb-28 md:p-6 md:pb-28">
      <InventoryHeader state={state} canViewSacks={canViewSacks} />
      {activeSackView ? (
        <RetailSackLocationInventory
          key={state.companyKey}
          companyId={state.companyKey}
          locations={locations}
          initialLocation={activeSackView.location}
          initialReference={activeSackView.reference}
          onBack={() => setSackView(null)}
        />
      ) : (
        <>
          <InventoryOverview state={state} locations={locations} />
          <RetailInventoryFilters state={state} view={view} onView={setView} />
          {canViewSacks && state.receiptFilters?.sack && (
            <div className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{t("retail.retailInventory.forExactRemainingQuantitiesFromThis")}</span>
              <Button variant="outline" onClick={openSackView}>
                {t("retail.retailInventory.openExactSackStock")}
              </Button>
            </div>
          )}
          <RetailInventoryCatalog state={state} view={view} />
        </>
      )}
      <ProductEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        product={editingProduct}
        brands={brands}
        locations={locations}
      />
      {bulkBar}
      {actionDialogs}
    </div>
  );
}

type InventoryState = ReturnType<typeof useRetailInventoryState>;
function InventoryDetail({ state }: { state: InventoryState }) {
  const { t } = useModuleTranslation(retailCatalog);

  const {
    detailProduct,
    detailFailed,
    navigate,
    recordChanges,
    setEditingProduct,
    setEditorOpen,
    catalogFilters,
    selected,
    toggleVariant,
    toggleVariants,
    openEditor,
    setProductActive,
    handleVariantAction,
    bulkBar,
    actionDialogs,
    editorOpen,
    editingProduct,
    brands,
    locations,
  } = state;

  if (!detailProduct) {
    return (
      <div className="space-y-3 p-6 text-sm text-muted-foreground">
        <p data-i18n-ui>{detailFailed ? t("retail.retailProductNotFound") : t("retail.loadingProduct")}</p>
        {detailFailed && (
          <Button variant="outline" onClick={() => navigate("/retail/inventory")}>
            <ArrowLeft className="me-2 h-4 w-4 rtl:-scale-x-100" /> {t("retail.retailInventory.inventory")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <RetailStockByColorSizeCard
      detailProduct={detailProduct}
      recordChanges={recordChanges}
      setEditingProduct={setEditingProduct}
      setEditorOpen={setEditorOpen}
      catalogFilters={catalogFilters}
      selected={selected}
      toggleVariant={toggleVariant}
      toggleVariants={toggleVariants}
      openEditor={openEditor}
      setProductActive={setProductActive}
      handleVariantAction={handleVariantAction}
      bulkBar={bulkBar}
      actionDialogs={actionDialogs}
      editorOpen={editorOpen}
      editingProduct={editingProduct}
      brands={brands}
      locations={locations}
    />
  );
}

function InventoryHeader({ state, canViewSacks }: { state: InventoryState; canViewSacks: boolean }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { recordChanges, setEditingProduct, setEditorOpen } = state;
  return (
    <PageHeader
      title={t("retail.retailInventory.retailInventory")}
      subtitle={t("retail.manageProductsVariantsAnd")}
      icon={<Boxes className="h-6 w-6" />}
    >
      <ShareRetailCatalog key={state.companyKey} companyId={state.companyKey} />
      <RetailOnlineOrdersButton key={`orders-${state.companyKey}`} companyId={state.companyKey} />
      {canViewSacks && <RetailSackManagementButton key={state.companyKey} companyId={state.companyKey} />}
      {!recordChanges.isCreateOnly && <RetailSackHistoryButton key={state.companyKey} companyId={state.companyKey} />}
      <Button
        className="gap-2"
        onClick={() => {
          setEditingProduct(null);
          setEditorOpen(true);
        }}
      >
        <Plus className="h-4 w-4" /> {t("retail.retailInventory.addProduct")}
      </Button>
    </PageHeader>
  );
}

function InventoryOverview({ state, locations }: { state: InventoryState; locations: Location[] }) {
  return (
    <RetailInventoryOverview
      key={state.companyKey}
      companyId={state.companyKey}
      canManageLocations={state.canManageLocations}
      overview={state.overview}
      locations={locations}
      locationId={state.locationId}
      onLocation={(id) => {
        state.setPage(1);
        state.setLocationId(id);
      }}
      loading={state.overviewLoading}
      failed={state.overviewFailed}
    />
  );
}
