// Extracted from ./StockItemCreateDialog.tsx
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import type { ClientErrorLike } from "@/lib/clientError";
import { useForm, type SubmitErrorHandler } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { insertStockItemSchema, type InsertStockItem } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { z } from "zod";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export interface StockItemCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface StockGroup {
  id: number;
  code: string;
  name: string;
}

interface StockGrade {
  id: number;
  name: string;
}

interface StockCategory {
  id: number;
  name: string;
}

// Extend the schema to make companyId optional for the form
// (companyId is added during submission); stockGroupId is required
const formSchema = insertStockItemSchema.extend({
  stockGroupId: z.number({
    get error() {
      return stockItemsText("stock-items.stockGroupIsRequired");
    },
  }),
  companyId: z.number().optional(),
  gradeId: z.number().nullable().optional(),
  categoryId: z.number().nullable().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export function useStockItemCreateForm(
  open: StockItemCreateDialogProps["open"],
  onOpenChange: StockItemCreateDialogProps["onOpenChange"]
) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();

  // Fetch stock groups
  const { data: stockGroups = [] } = useQuery<StockGroup[]>({
    queryKey: [API.stockGroups.list.path],
    enabled: open,
  });

  const { data: stockGrades = [] } = useQuery<StockGrade[]>({
    queryKey: ["/api/stock-grades"],
    enabled: open,
  });

  const { data: stockCategories = [] } = useQuery<StockCategory[]>({
    queryKey: ["/api/stock-categories"],
    enabled: open,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      code: "",
      name: "",
      uom: "",
      stockGroupId: undefined,
      gradeId: null,
      categoryId: null,
      sellingPrice: "0.00",
      openingQty: "0",
      openingRate: "0.00",
      openingValue: "0.00",
      reorderLevel: "0",
      active: true,
    },
    mode: "onSubmit",
    shouldFocusError: true,
  });

  // Create mutation
  const createMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (data: InsertStockItem) => {
      return await apiRequest("POST", API.stockItems.list.path, data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      toast({ title: t("stock-items.stockItemCreated"), description: t("stock-items.stockItemCreatedSuccessfully") });
      form.reset();
      onOpenChange(false);
    },
    onError: (error: ClientErrorLike) => {
      if (error.name === "OfflineQueued") {
        form.reset();
        onOpenChange(false);
        return;
      }
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: t("stock-items.creationFailed"),
        description: error.message || t("stock-items.failedCreateStock"),
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: FormValues) => {
    if (!selectedCompany) {
      toast({
        title: t("stock-items.noCompanySelected"),
        description: t("stock-items.pleaseSelectCompany"),
        variant: "destructive",
      });
      return;
    }

    createMutation.mutate({
      ...data,
      companyId: selectedCompany.id,
    } as InsertStockItem);
  };

  const onInvalid: SubmitErrorHandler<FormValues> = (errors) => {
    const errorMessages = Object.values(errors)
      .map((err) => (typeof err?.message === "string" ? err.message : undefined))
      .filter((message): message is string => Boolean(message));

    if (errorMessages.length > 0) {
      toast({ title: t("stock-items.validationError"), description: errorMessages.join(", "), variant: "destructive" });
    }
  };
  return { stockGroups, stockGrades, stockCategories, form, createMutation, onSubmit, onInvalid };
}
