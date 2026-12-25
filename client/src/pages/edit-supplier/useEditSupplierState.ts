// Extracted from ./EditSupplier.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useEffect } from "react";
import { useLocation, useParams } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { insertSupplierSchema } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import type { ApiListRow } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { editSupplierText as t } from "@/i18n/catalog/edit-supplier";

type SupplierFormValues = {
  code: string;
  legalName: string;
  openingBalance: string;
  active: boolean;
  stockGroupId: number | null;
};

export function useEditSupplierState() {
  const params = useParams();
  const [, navigate] = useLocation();
  const handleBack = useBackToParent();
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const supplierId = params.id ? parseInt(params.id) : null;
  useEscapeToParent(selectedCompany?.companyType === "properties" ? "/properties/suppliers" : "/suppliers");

  const { data: supplier, isLoading } = useQuery({
    queryKey: [`/api/suppliers/${supplierId}`],
    enabled: !!supplierId,
  });

  const { data: stockGroups = [] } = useQuery<ApiListRow[]>({
    queryKey: [API.stockGroups.list.path, selectedCompany?.id],
    enabled: !!selectedCompany?.id,
    queryFn: async () => {
      const res = await fetch(API.stockGroups.list.path, { credentials: "include" });
      return res.ok ? res.json() : [];
    },
  });

  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(
      insertSupplierSchema
        .pick({
          code: true,
          legalName: true,
          openingBalance: true,
          active: true,
          stockGroupId: true,
        })
        .partial()
    ),
    defaultValues: {
      code: "",
      legalName: "",
      openingBalance: "0.00",
      active: true,
      stockGroupId: null as number | null,
    },
  });

  const { dirtyFields } = form.formState;

  useEffect(() => {
    if (supplier) {
      form.reset({
        code: String((supplier as { code: unknown }).code || ""),
        legalName: String((supplier as { legalName: unknown }).legalName || ""),
        openingBalance: String((supplier as { openingBalance: unknown }).openingBalance || "0.00"),
        active: Boolean((supplier as { active: unknown }).active),
        stockGroupId:
          (supplier as { stockGroupId: number | null | undefined }).stockGroupId ??
          (supplier as { stock_group_id: number | null | undefined }).stock_group_id ??
          null,
      });
    }
  }, [form, supplier]);

  const updateMutation = useMutation({
    mutationFn: async (data: Partial<SupplierFormValues>) => {
      const res = await apiRequest("PATCH", `/api/suppliers/${supplierId}`, data);
      return (await res.json()) as { legalName?: string };
    },
    onSuccess: (data) => {
      toast({
        title: t("edit-supplier.updated"),
        description: t("edit-supplier.supplierUpdated", { legalName: String(data.legalName) }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/suppliers/stats"] });
      void queryClient.invalidateQueries({
        queryKey: [`/api/suppliers/${supplierId}`],
      });
      navigate(selectedCompany?.companyType === "properties" ? "/properties/suppliers" : "/suppliers");
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("edit-supplier.updateFailed"),
        description: error.message || t("edit-supplier.failedUpdateSupplier"),
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: SupplierFormValues) => {
    // A rename should not send stale values for the opening balance or other fields.
    const patch = Object.fromEntries(
      Object.entries(data).filter(([key]) => dirtyFields[key as keyof SupplierFormValues])
    );
    if (Object.keys(patch).length) updateMutation.mutate(patch);
  };
  return {
    navigate,
    handleBack,
    isLoading,
    supplier,
    stockGroups,
    form,
    updateMutation,
    onSubmit,
  };
}
