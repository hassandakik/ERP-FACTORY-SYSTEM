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
  stockGroupId: z.number({ error: "Stock Group is required" }),
  companyId: z.number().optional(),
  gradeId: z.number().nullable().optional(),
  categoryId: z.number().nullable().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export function useStockItemCreateForm(
  open: StockItemCreateDialogProps["open"],
  onOpenChange: StockItemCreateDialogProps["onOpenChange"]
) {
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
      toast({
        title: "Stock Item Created",
        description: "The stock item has been created successfully.",
      });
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
        title: "Creation Failed",
        description: error.message || "Failed to create stock item",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: FormValues) => {
    if (!selectedCompany) {
      toast({
        title: "No Company Selected",
        description: "Please select a company first",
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
      toast({
        title: "Validation Error",
        description: errorMessages.join(", "),
        variant: "destructive",
      });
    }
  };
  return { stockGroups, stockGrades, stockCategories, form, createMutation, onSubmit, onInvalid };
}
