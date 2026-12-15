import { useState } from "react";
import { DeleteConfirmDialog } from "@/components/ConfirmationDialog";
import { PageHeader } from "@/components/PageHeader";
import {
  Plus,
  Package,
  Upload,
  Download,
  ChevronDown,
  Layers3,
  Archive,
  Tags,
  FileSpreadsheet,
  Palette,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { CreateBaleProductDialog } from "../../components/CreateBaleProductDialog";
import { AdminAuthDialog } from "@/components/AdminAuthDialog";
import { useBaleProductsModel } from "./useBaleProductsModel";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { BaleProductsDialog1 } from "./components/BaleProductsDialog1";
import { BaleProductsDialog2 } from "./components/BaleProductsDialog2";
import { BaleProductsView1 } from "./components/BaleProductsView1";
import { BaleProductsCategoryManager } from "./BaleProductsCategoryManager";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";

/** Standalone route entry. Route components receive router props, so the hub uses `BaleProductsContent` directly. */
export default function BaleProducts() {
  return <BaleProductsContent />;
}

/** `embedded` hides the page title when rendered as the Bale Products tab of the Bales hub. */
export function BaleProductsContent({
  embedded = false,
  catalogView,
}: {
  embedded?: boolean;
  catalogView?: Parameters<typeof useBaleProductsModel>[0];
}) {
  const model = useBaleProductsModel(catalogView);
  const [showColors, setShowColors] = useState(false);
  const mhd = useFactoryMhdView();
  const {
    createDialogOpen,
    setCreateDialogOpen,
    adminAuthOpen,
    setAdminAuthOpen,
    pendingAdminAuth,
    setPendingAdminAuth,
    showCategories,
    setShowCategories,
    expandedCategories,
    setExpandedCategories,
    newCategoryName,
    setNewCategoryName,
    editingCategory,
    setEditingCategory,
    pendingDelete,
    setPendingDelete,
    fileInputRef,
    isAdmin,
    hideAvgRate,
    hideSellingPriceBP,
    products,
    categories,
    createCategoryMutation,
    updateCategoryMutation,
    deleteCategoryMutation,
    handleExportExcel,
    handleExportNoPrices,
    handleExportSources,
    handleDownloadTemplate,
    handleFileSelect,
    canChangeExistingRecords,
    canCreate,
  } = model;
  const canCreateCategory = canCreate("POST", API.factory.categories.path);

  const canCreateProduct = canCreate("POST", API.factory.baleProducts.path);
  const headerActions = (isAdmin || canCreateProduct) && (
    <>
      {isAdmin && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="border-border bg-white/80 shadow-sm dark:border-blue-300/30 dark:bg-card/80"
              data-testid="button-actions-menu"
            >
              Actions
              <ChevronDown className="h-3 w-3 ms-2" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Display</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => setShowColors((visible) => !visible)}
              data-testid="menu-toggle-product-colors"
            >
              <Palette className="h-4 w-4 me-2" />
              {showColors ? "Hide Label Colors" : "Show Label Colors"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Categories</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setShowCategories(!showCategories)} data-testid="menu-manage-categories">
              <Tags className="h-4 w-4 me-2" />
              {showCategories ? "Hide Categories" : "Manage Categories"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Make Your Order</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={voidAsync(() => handleExportExcel("selling"))}
              data-testid="menu-export-selling-price"
            >
              <FileSpreadsheet className="h-4 w-4 me-2" />
              Selling Price
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={voidAsync(() => handleExportExcel("production"))}
              data-testid="menu-export-production-price"
            >
              <FileSpreadsheet className="h-4 w-4 me-2" />
              Production Price
            </DropdownMenuItem>
            <DropdownMenuItem onClick={voidAsync(handleExportNoPrices)} data-testid="menu-export-no-prices">
              <FileSpreadsheet className="h-4 w-4 me-2" />
              No Prices
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Import / Template</DropdownMenuLabel>
            <DropdownMenuItem onClick={voidAsync(handleExportSources)} data-testid="menu-export-product-sources">
              <FileSpreadsheet className="h-4 w-4 me-2" />
              Export Product Sources
            </DropdownMenuItem>
            <DropdownMenuItem onClick={voidAsync(handleDownloadTemplate)} data-testid="menu-download-template">
              <Download className="h-4 w-4 me-2" />
              Download Template
            </DropdownMenuItem>
            {canChangeExistingRecords && (
              <DropdownMenuItem onClick={() => fileInputRef.current?.click()} data-testid="menu-import-excel">
                <Upload className="h-4 w-4 me-2" />
                Import Excel
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {canCreateProduct && (
        <Button
          onClick={() => {
            if (isAdmin) {
              setCreateDialogOpen(true);
            } else {
              setAdminAuthOpen(true);
            }
          }}
          data-testid="button-create-product"
          className="bg-blue-600 text-white shadow-md shadow-blue-500/20 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          <Plus className="h-4 w-4 me-2" />
          Create Product
        </Button>
      )}
    </>
  );

  return (
    <div className="container mx-auto max-w-none space-y-5 px-3 py-4 sm:px-6 sm:py-6" data-bale-products-modern="true">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.csv"
        className="hidden"
        onChange={voidAsync(handleFileSelect)}
        data-testid="input-import-file"
      />

      {/* ── Page header ── */}
      {embedded ? (
        headerActions && <div className="flex flex-wrap items-center justify-end gap-2">{headerActions}</div>
      ) : (
        <PageHeader
          title="Bale Products"
          subtitle="Manage product types for bale production"
          icon={<Package className="h-5 w-5" aria-hidden="true" />}
        >
          {headerActions}
        </PageHeader>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          {
            label: "Total Products",
            value: products?.length ?? 0,
            icon: Package,
            style:
              "border-blue-200 bg-blue-50/80 text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-200",
          },
          {
            label: "Categories",
            value: categories?.length ?? 0,
            icon: Tags,
            style:
              "border-violet-200 bg-violet-50/80 text-violet-700 dark:border-violet-400/25 dark:bg-violet-500/15 dark:text-violet-200",
          },
          {
            label: "Active Products",
            value: (products ?? []).filter((product) => product.active !== false).length,
            icon: Layers3,
            style: "border-success-soft-border bg-emerald-50/80 text-success-soft-foreground dark:bg-emerald-500/15",
          },
          {
            label: "Hidden Products",
            value: (products ?? []).filter((product) => product.active === false).length,
            icon: Archive,
            style: "border-warning-soft-border bg-amber-50/80 text-warning-soft-foreground dark:bg-amber-500/15",
          },
        ].map(({ label, value, icon: Icon, style }) => (
          <div key={label} className={`flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3 shadow-sm ${style}`}>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-current/15 bg-white/50 dark:bg-white/5">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium opacity-80">{label}</p>
              <p className="text-xl font-bold leading-tight tabular-nums">{value.toLocaleString()}</p>
            </div>
          </div>
        ))}
      </div>

      {showCategories && (
        <BaleProductsCategoryManager
          canCreateCategory={canCreateCategory}
          newCategoryName={newCategoryName}
          setNewCategoryName={setNewCategoryName}
          createCategoryMutation={createCategoryMutation}
          categories={categories}
          mhd={mhd}
          products={products}
          expandedCategories={expandedCategories}
          editingCategory={editingCategory}
          setEditingCategory={setEditingCategory}
          updateCategoryMutation={updateCategoryMutation}
          setExpandedCategories={setExpandedCategories}
          canChangeExistingRecords={canChangeExistingRecords}
          setPendingDelete={setPendingDelete}
          deleteCategoryMutation={deleteCategoryMutation}
          hideAvgRate={hideAvgRate}
          hideSellingPriceBP={hideSellingPriceBP}
        />
      )}

      {/* ── Product List ── */}
      <BaleProductsView1 model={model} showColors={showColors} />

      <CreateBaleProductDialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          setCreateDialogOpen(open);
          if (!open) setPendingAdminAuth(null);
        }}
        adminAuth={pendingAdminAuth}
      />

      <AdminAuthDialog
        open={adminAuthOpen}
        onOpenChange={(open) => {
          setAdminAuthOpen(open);
        }}
        action="create a new bale product"
        onAuthorized={(credentials) => {
          setPendingAdminAuth(credentials);
          setAdminAuthOpen(false);
          setCreateDialogOpen(true);
        }}
      />

      <BaleProductsDialog1 model={model} />

      <BaleProductsDialog2 model={model} />
      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={() => {
          pendingDelete?.();
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
