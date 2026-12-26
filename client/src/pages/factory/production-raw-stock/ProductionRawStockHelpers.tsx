import { Tag, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useSupplierCategoriesData } from "./useSupplierCategoriesData";
import { labelled } from "../shared/factoryA11yProps";
import { SupplierCategoryRow } from "./SupplierCategoryRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const categoryTrigger = (id: number) => ({
  className: "h-7 w-40 text-xs",
  ...labelled(factoryRawText("factory-raw.category"), `select-supplier-category-${id}`),
});

export function parseAccountValue(val: string): { type: "ledger" | "supplier"; id: number } | null {
  if (!val) return null;
  if (val.startsWith("SUP:")) return { type: "supplier", id: parseInt(val.slice(4)) };
  const n = parseInt(val);
  return isNaN(n) ? null : { type: "ledger", id: n };
}

interface AccountComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  accounts: { id: number; name: string; code?: string; accountType?: string; subType?: string }[];
  suppliers?: { id: number; name: string }[];
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
}

export function AccountCombobox({
  value,
  onValueChange,
  accounts,
  suppliers,
  placeholder = "Select account",
  disabled = false,
  testId,
}: AccountComboboxProps) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  const options = [
    ...accounts.map((account) => ({ value: String(account.id), name: account.name })),
    ...(suppliers ?? []).map((supplier) => ({ value: `SUP:${supplier.id}`, name: supplier.name })),
  ];

  return (
    <UnifiedAccountPicker
      options={options}
      value={value}
      onChange={onValueChange}
      placeholder={placeholder}
      searchPlaceholder={t("factory-raw.searchAccountOrSupplier")}
      disabled={disabled}
      testId={testId}
      optionTestId={(key) =>
        key.startsWith("SUP:") ? `option-factory-supplier-${key.slice(4)}` : `option-ledger-account-${key}`
      }
    />
  );
}

export function SupplierCategoriesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const supplierCategoriesData = useSupplierCategoriesData(open);
  const {
    newCatName,
    setNewCatName,
    wrapAdminAction,
    AdminDialog,
    deletingId,
    setDeletingId,
    recordChanges,
    canCreateCategory,
    categories,
    fullSuppliers,
    createMutation,
    deleteMutation,
    assignMutation,
  } = supplierCategoriesData;

  const catToDelete = deletingId ? categories.find((c) => c.id === deletingId) : null;
  const supplierCountForCat = (catId: number) => fullSuppliers.filter((s) => s.supplierCategoryId === catId).length;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) onClose();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4" />
              {t("factory-raw.manageSupplierCategories")}
            </DialogTitle>
            <DialogDescription>{t("factory-raw.createCategoriesToGroup")}</DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-6">
            {canCreateCategory && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{t("factory-raw.newCategory")}</label>
                <div className="flex gap-2">
                  <Input
                    placeholder={t("factory-raw.eGCyprusAustralia")}
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newCatName.trim())
                        wrapAdminAction(() => createMutation.mutate(newCatName), t("factory-raw.createCategory"));
                    }}
                    data-testid="input-new-category-name"
                  />
                  <Button
                    onClick={() => {
                      if (newCatName.trim())
                        wrapAdminAction(() => createMutation.mutate(newCatName), t("factory-raw.createCategory"));
                    }}
                    disabled={!newCatName.trim() || createMutation.isPending}
                    data-testid="button-create-category"
                  >
                    <Plus className="h-4 w-4 me-1" />
                    {t("factory-raw.add")}
                  </Button>
                </div>
              </div>
            )}

            {categories.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{t("factory-raw.categories")}</label>
                <div className="border rounded-md divide-y">
                  {categories.map((cat) => (
                    <SupplierCategoryRow
                      key={cat.id}
                      cat={cat}
                      data={supplierCategoriesData}
                      supplierCount={supplierCountForCat(cat.id)}
                    />
                  ))}
                </div>
              </div>
            )}

            {fullSuppliers.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{t("factory-raw.assignSuppliersToCategories")}</label>
                <div className="border rounded-md divide-y">
                  {fullSuppliers.map((sup) => (
                    <div key={sup.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="flex-1 text-sm truncate">{sup.name}</span>
                      <Select
                        disabled={!recordChanges.allowed}
                        value={sup.supplierCategoryId != null ? String(sup.supplierCategoryId) : "none"}
                        onValueChange={(val) => {
                          wrapAdminAction(
                            () =>
                              assignMutation.mutate({
                                supplierId: sup.id,
                                categoryId: val === "none" ? null : parseInt(val),
                              }),
                            t("factory-raw.assignCategory")
                          );
                        }}
                      >
                        <SelectTrigger {...categoryTrigger(sup.id)}>
                          <SelectValue placeholder={t("factory-raw.uncategorized")} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">{t("factory-raw.uncategorized")}</SelectItem>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <AlertDialog
            open={!!deletingId}
            onOpenChange={(open) => {
              if (!open) setDeletingId(null);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{tNode("factory-raw.deleteCategory", { name: catToDelete?.name })}</AlertDialogTitle>
                <AlertDialogDescription>{t("factory-raw.suppliersInThisCategory")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("factory-raw.cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    if (deletingId) {
                      const categoryId = deletingId;
                      wrapAdminAction(() => deleteMutation.mutate(categoryId), t("factory-raw.deleteCategory2"));
                    }
                  }}
                >
                  {t("factory-raw.delete2")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
