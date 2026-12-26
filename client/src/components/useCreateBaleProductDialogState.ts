// Extracted from ./CreateBaleProductDialog.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { FactoryBaleProduct, FactoryCategory } from "@shared/schema";
import { productSourceOptions } from "@shared/factoryProductSource";
import { API } from "@/lib/api/endpoints";
import { productNamesText } from "@/i18n/catalog/product-names";

const formSchema = z.object({
  grade: z.string().min(1, { error: () => productNamesText("product-names.gradeIsRequired") }),
  name: z.string().min(1, { error: () => productNamesText("product-names.englishProductNameIsRequired") }),
  nameAr: z.string().optional(),
  categoryId: z.string().optional(),
  source: z.string().optional(),
  weightPerBaleKg: z.string().optional(),
  description: z.string().optional(),
  descriptionAr: z.string().optional(),
  sellingPrice: z.string().optional(),
  labelDesignColor: z.string().optional(),
});

export interface CreateBaleProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adminAuth?: { username: string; password: string } | null;
  onClose?: () => void;
}

export function useCreateBaleProductDialogState({
  onOpenChange,
  adminAuth,
}: Pick<CreateBaleProductDialogProps, "onOpenChange" | "adminAuth">) {
  const { colors } = useLabelDesignColors();
  const canCreateProduct = useExistingRecordChangeAccess().canCreate("POST", API.factory.baleProducts.path);

  const companyId = useCompany().selectedCompany?.id;
  const { data: categories } = useQuery<FactoryCategory[]>({
    queryKey: companyQueryKey(API.factory.categories.path, companyId),
  });
  const { data: products } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(API.factory.baleProducts.path, companyId),
    enabled: Boolean(companyId),
  });
  const sources = productSourceOptions(products ?? []);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      grade: "",
      name: "",
      nameAr: "",
      categoryId: "",
      source: "",
      weightPerBaleKg: "",
      description: "",
      descriptionAr: "",
      sellingPrice: "",
      labelDesignColor: "",
    },
  });

  const createMutation = useSaveAction({
    mutationFn: async (data: z.infer<typeof formSchema>) => {
      const body: Record<string, unknown> = {
        name: data.name.trim(),
        nameEn: data.name.trim(),
        nameAr: data.nameAr?.trim() || null,
        descriptionEn: data.description?.trim() || null,
        descriptionAr: data.descriptionAr?.trim() || null,
        grade: data.grade,
      };
      if (data.categoryId && data.categoryId !== "none") body.categoryId = Number.parseInt(data.categoryId, 10);
      if (data.source?.trim()) body.source = data.source.trim();
      if (data.weightPerBaleKg) body.weightPerBaleKg = data.weightPerBaleKg;
      if (data.description) body.description = data.description.trim();
      if (data.sellingPrice) body.sellingPrice = data.sellingPrice;
      if (data.labelDesignColor) body.labelDesignColor = data.labelDesignColor;
      if (adminAuth) body.adminAuth = adminAuth;

      const response = await factoryApiRequest("POST", API.factory.baleProducts.path, body);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || productNamesText("product-names.failedToCreateProduct"));
      return payload;
    },
    invalidate: [[API.factory.baleProducts.path]],
    success: (product: { name?: string; nameEn?: string; articleCode?: string }) => ({
      title: productNamesText("product-names.productCreated"),
      description: productNamesText("product-names.createdWithArticleCode", {
        nameEn: product.nameEn || product.name || productNamesText("product-names.product"),
        articleCode: product.articleCode || "—",
      }),
    }),
    onSaved: () => {
      form.reset();
      onOpenChange(false);
    },
    errorTitle: productNamesText("product-names.saveFailed"),
  });
  return { colors, canCreateProduct, categories, sources, form, createMutation };
}
