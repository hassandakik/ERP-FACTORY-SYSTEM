// Extracted from ./CompaniesTab.tsx to keep that module under the source-size cap.
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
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
import { useCompaniesTabData } from "./useCompaniesTabData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";
export type { CompanyFormValues } from "./useCompaniesTabData";

export function useCompaniesTabState() {
  const {
    isCompanyDialogOpen,
    setIsCompanyDialogOpen,
    editingCompany,
    setEditingCompany,
    companySearch,
    setCompanySearch,
    setShowInactive,
    showInactive,
    companyToDelete,
    setCompanyToDelete,
    deleteConfirmationCode,
    setDeleteConfirmationCode,
    forceDeleteWithHistory,
    setForceDeleteWithHistory,
    refetchCompanies,
    isCompaniesError,
    companies,
    isLoadingCompanies,
    companyForm,
    createCompanyMutation,
    deleteCompanyMutation,
    handleEditCompany,
  } = useCompaniesTabData();
  return {
    refetchCompanies,
    isCompaniesError,
    companies,
    companyForm,
    deleteConfirmationCode,
    forceDeleteWithHistory,
    setDeleteConfirmationCode,
    setForceDeleteWithHistory,
    setShowInactive,
    showInactive,
    companySearch,
    companyToDelete,
    createCompanyMutation,
    deleteCompanyMutation,
    editingCompany,
    handleEditCompany,
    isCompanyDialogOpen,
    isLoadingCompanies,
    setCompanySearch,
    setCompanyToDelete,
    setEditingCompany,
    setIsCompanyDialogOpen,
  };
}

export function CompaniesTabSection({ companyForm }: Pick<ReturnType<typeof useCompaniesTabState>, "companyForm">) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <FormField
        control={companyForm.control}
        name="baseCurrency"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("settings-system.baseCurrency")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value || "USD"}>
              <FormControl>
                <SelectTrigger data-testid="select-base-currency">
                  <SelectValue placeholder={t("settings-system.selectCurrency")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="USD">USD</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={companyForm.control}
        name="displayCurrency"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("settings-system.displayCurrency")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value || "none"}>
              <FormControl>
                <SelectTrigger data-testid="select-display-currency">
                  <SelectValue placeholder={t("settings-system.none")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="none">{t("settings-system.none")}</SelectItem>
                <SelectItem value="CFA">CFA</SelectItem>
                <SelectItem value="ZMW">{t("settings-system.zmwZambianKwachaK")}</SelectItem>
                <SelectItem value="EUR">EUR</SelectItem>
                <SelectItem value="GBP">GBP</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}

export function CompaniesTabAlertDialogSection({
  companyToDelete,
  deleteCompanyMutation,
  deleteConfirmationCode,
  forceDeleteWithHistory,
  setCompanyToDelete,
  setDeleteConfirmationCode,
  setForceDeleteWithHistory,
}: Pick<
  ReturnType<typeof useCompaniesTabState>,
  | "companyToDelete"
  | "deleteCompanyMutation"
  | "deleteConfirmationCode"
  | "forceDeleteWithHistory"
  | "setCompanyToDelete"
  | "setDeleteConfirmationCode"
  | "setForceDeleteWithHistory"
>) {
  const { t, tNode } = useModuleTranslation(settingsSystemCatalog);
  return (
    <AlertDialog
      open={!!companyToDelete}
      onOpenChange={(open) => {
        if (!open) {
          setCompanyToDelete(null);
          setDeleteConfirmationCode("");
          setForceDeleteWithHistory(false);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("settings-system.deleteCompany2")}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>{tNode("settings-system.areYouSureYou", { name: <strong>{companyToDelete?.name}</strong> })}</p>
              <p className="text-destructive font-medium">{t("settings-system.inactiveCompaniesMayBe")}</p>
              <DeletedWithCompanyList />
              <p className="font-bold text-destructive mt-2">{t("settings-system.thisActionCannotBe")}</p>
              <ForceDeleteChoice
                forceDeleteWithHistory={forceDeleteWithHistory}
                setForceDeleteWithHistory={setForceDeleteWithHistory}
              />
              {forceDeleteWithHistory && (
                <div className="space-y-1">
                  <p className="text-sm">
                    {tNode("settings-system.typeCompanyCodeTo", { code: <strong>{companyToDelete?.code}</strong> })}
                  </p>
                  <Input
                    value={deleteConfirmationCode}
                    onChange={(event) => setDeleteConfirmationCode(event.target.value)}
                    placeholder={t("settings-system.exactCompanyCode")}
                    data-testid="input-force-delete-company-code"
                    autoComplete="off"
                  />
                </div>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete-company">
            {t("settings-system.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              // Stay open until the server answers, so a refusal can be read and retried.
              event.preventDefault();
              if (!companyToDelete) return;
              deleteCompanyMutation.mutate({
                id: companyToDelete.id,
                forceDeleteWithHistory,
                confirmedCompanyCode: deleteConfirmationCode,
              });
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={
              deleteCompanyMutation.isPending ||
              (forceDeleteWithHistory && deleteConfirmationCode !== companyToDelete?.code)
            }
            data-testid="button-confirm-delete-company"
          >
            {deleteCompanyMutation.isPending ? t("settings-system.deleting") : t("settings-system.deleteCompany2")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeletedWithCompanyList() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <ul className="list-disc list-inside text-sm space-y-1 ms-2">
      <li>{t("settings-system.allLocationsAndInventory")}</li>
      <li>{t("settings-system.allLedgerAccountsAnd")}</li>
      <li>{t("settings-system.allVouchersAndTransactions")}</li>
      <li>{t("settings-system.allPurchaseOrdersAnd")}</li>
      <li>{t("settings-system.allEmployeesAndCustomers")}</li>
      <li>{t("settings-system.allUserRoleAssignments")}</li>
    </ul>
  );
}

function ForceDeleteChoice({
  forceDeleteWithHistory,
  setForceDeleteWithHistory,
}: {
  forceDeleteWithHistory: boolean;
  setForceDeleteWithHistory: (value: boolean) => void;
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <label className="flex items-start gap-2 text-sm">
      <Checkbox
        checked={forceDeleteWithHistory}
        onCheckedChange={(checked) => setForceDeleteWithHistory(checked === true)}
        data-testid="checkbox-force-delete-history"
      />
      {t("settings-system.permanentlyRemoveAccountingHis")}
    </label>
  );
}
