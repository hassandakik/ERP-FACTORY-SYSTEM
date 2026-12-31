// Extracted from ./useCompaniesTabState.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type Company, insertCompanySchema } from "@shared/schema";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

export type CompanyFormValues = z.infer<typeof insertCompanySchema>;

/** Passed with the request: the dialog's own state may be cleared while it is being sent. */
type CompanyDeletion = { id: number; forceDeleteWithHistory: boolean; confirmedCompanyCode: string };

export const BLANK_COMPANY: CompanyFormValues = {
  name: "",
  code: "",
  companyType: "erp",
  active: true,
  baseCurrency: "USD",
  displayCurrency: "none",
  parentCompanyId: undefined,
  partnerName: null,
  partnerNameAr: null,
};

/** A saved company as the form shows it. */
function savedCompanyValues(company: Company): CompanyFormValues {
  return {
    name: company.name,
    code: company.code,
    companyType: (company.companyType || "erp") as CompanyFormValues["companyType"],
    active: company.active ?? true,
    baseCurrency: company.baseCurrency || "USD",
    displayCurrency: company.displayCurrency || "none",
    parentCompanyId: company.parentCompanyId ?? null,
    partnerName: company.partnerName,
    partnerNameAr: company.partnerNameAr,
  };
}

export function useCompaniesTabData() {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const { toast } = useToast();
  const [isCompanyDialogOpen, setIsCompanyDialogOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [companySearch, setCompanySearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [deleteConfirmationCode, setDeleteConfirmationCode] = useState("");
  const [forceDeleteWithHistory, setForceDeleteWithHistory] = useState(false);
  const {
    data: companies = [],
    isLoading: isLoadingCompanies,
    isError: isCompaniesError,
    refetch: refetchCompanies,
  } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
  });

  const companyForm = useForm<CompanyFormValues>({
    resolver: zodResolver(insertCompanySchema),
    defaultValues: BLANK_COMPANY,
  });

  const createCompanyMutation = useMutation({
    mutationFn: async (data: CompanyFormValues) => {
      const payload = { ...data, displayCurrency: data.displayCurrency === "none" ? null : data.displayCurrency };
      if (editingCompany) {
        const res = await apiRequest("PATCH", `/api/companies/${editingCompany.id}`, payload);
        return res.json();
      } else {
        const res = await apiRequest("POST", API.companies.list.path, payload);
        return res.json();
      }
    },
    onSuccess: () => {
      toast({
        title: editingCompany ? t("settings-system.updated") : t("settings-system.created"),
        description: editingCompany ? t("settings-system.companyUpdated") : t("settings-system.companyCreated"),
      });
      void queryClient.invalidateQueries({ queryKey: [API.companies.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/user/companies"] });
      if (editingCompany) {
        void queryClient.invalidateQueries({ queryKey: [`/api/companies/${editingCompany.id}`] });
        void queryClient.invalidateQueries({ queryKey: ["/api/exchange-rates"] });
      }

      // Supplier visibility for PO Import depends on companies.parentCompanyId.
      // A cached empty supplier list can otherwise survive for the normal
      // 30-minute reference-data stale window after creating/editing a company.
      // Remove both the strict and inherited supplier caches so the next picker
      // request is guaranteed to use the relationship just saved.
      queryClient.removeQueries({
        predicate: (query) => {
          const first = query.queryKey[0];
          return typeof first === "string" && first.startsWith(API.suppliers.list.path);
        },
      });

      setIsCompanyDialogOpen(false);
      setEditingCompany(null);
      companyForm.reset(BLANK_COMPANY);
    },
    onError: (error: ClientErrorLike) => {
      toast({
        title: t("settings-system.saveFailed"),
        description: error.message || t("settings-system.failedToSaveCompany"),
        variant: "destructive",
      });
    },
  });

  const deleteCompanyMutation = useSaveAction({
    mutationFn: async ({ id, ...confirmation }: CompanyDeletion) => {
      const res = await apiRequest("DELETE", `/api/companies/${id}`, confirmation);
      return res.json();
    },
    invalidate: [[API.companies.list.path], ["/api/user/companies"]],
    success: { title: t("settings-system.deleted"), description: t("settings-system.companyDeletedSuccessfully") },
    onSaved: () => {
      setCompanyToDelete(null);
      setDeleteConfirmationCode("");
      setForceDeleteWithHistory(false);
    },
    errorTitle: t("settings-system.deleteFailed"),
    errorFallback: t("settings-system.failedToDeleteCompany"),
  });

  function handleEditCompany(company: Company) {
    setEditingCompany(company);
    companyForm.reset(savedCompanyValues(company));
    setIsCompanyDialogOpen(true);
  }
  return {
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
  };
}
