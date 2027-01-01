import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useSaveAction } from "@/hooks/use-save-action";
import { SearchField } from "@/components/ui/search-field";
import { type SetStateAction, type Dispatch, useEffect, useState } from "react";
import { z } from "zod";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { useDebounce } from "@/hooks/use-debounce";
import { useCompany } from "@/contexts/CompanyContext";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BaleProductArabicEditBridge } from "@/components/BaleProductArabicEditBridge";
import { FACTORY_CATALOG_LANGUAGE_EVENT } from "@/components/FactoryCatalogLanguageSwitch";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { getApiRequest } from "@/lib/factoryApi";
import { useAppMode } from "@/contexts/AppModeContext";
import type { FactoryCatalogLanguage } from "@shared/factoryBilingualContract";
import { readFactoryCatalogLanguagePreference } from "@/lib/factoryCatalogPreference";
import { BaleProductsContent } from "../baleproducts/BaleProducts";
import type { TranslationFilter } from "./BaleProductsBilingualHelpers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { productNamesCatalog } from "@/i18n/catalog/product-names";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const categorySchema = z.object({ categoryNameEn: z.string(), categoryNameAr: z.string() });
const EMPTY_CATEGORY = { categoryNameEn: "", categoryNameAr: "" };

export default function BaleProductsBilingual({ embedded = false }: { embedded?: boolean }) {
  const { t } = useModuleTranslation(productNamesCatalog);
  const [language, setLanguage] = useState<FactoryCatalogLanguage>(() =>
    readFactoryCatalogLanguagePreference(typeof window === "undefined" ? null : window.localStorage)
  );
  const [catalogSearch, setCatalogSearch] = useState("");
  const requestSearch = useDebounce(catalogSearch.trim(), 250);
  const [translationFilter, setTranslationFilter] = useState<TranslationFilter>("all");
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const categoryForm = useFormDialogForm(categorySchema, EMPTY_CATEGORY);
  const appMode = useAppMode();
  const { selectedCompany } = useCompany();
  const modeApiRequest = getApiRequest(appMode);
  const recordChanges = useExistingRecordChangeAccess();
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });
  const isAdmin = hasRolePermission(currentUser?.role, "company.privileged");

  useEffect(() => {
    const handleLanguageChange = (event: Event) => {
      const next = (event as CustomEvent<FactoryCatalogLanguage>).detail;
      if (next !== "en" && next !== "ar" && next !== "fr") return;
      // The catalog query is keyed by company and language, not search text.
      setLanguage(next);
    };
    window.addEventListener(FACTORY_CATALOG_LANGUAGE_EVENT, handleLanguageChange);
    return () => window.removeEventListener(FACTORY_CATALOG_LANGUAGE_EVENT, handleLanguageChange);
  }, []);

  const createCategoryMutation = useSaveAction({
    mutationFn: async ({ categoryNameEn, categoryNameAr }: z.infer<typeof categorySchema>) => {
      const response = await modeApiRequest("POST", API.factory.categories.path, {
        name: categoryNameEn.trim(),
        nameAr: categoryNameAr.trim() || null,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || t("product-names.failedToCreateCategory"));
      return payload;
    },
    invalidate: [[API.factory.categories.path]],
    success: language === "ar" ? "تم إنشاء الفئة" : t("product-names.categoryCreated"),
    onSaved: () => {
      categoryForm.reset(EMPTY_CATEGORY);
      setCategoryDialogOpen(false);
    },
    errorTitle: t("product-names.saveFailed"),
  });

  return (
    <div
      data-factory-catalog-language={language}
      data-bale-products-modern="true"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <div className="w-full min-w-0 max-w-full px-3 pt-4 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-muted px-4 py-3 shadow-sm dark:bg-card  ">
          <div className="flex items-center gap-2 flex-wrap">
            <Select
              value={translationFilter}
              onValueChange={(value) => setTranslationFilter(value as TranslationFilter)}
            >
              <SelectTrigger
                className="h-9 w-56 rounded-md border-border bg-white/90 dark:bg-card"
                data-testid="select-translation-status"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("product-names.allTranslations")}</SelectItem>
                <SelectItem value="complete">{t("product-names.complete")}</SelectItem>
                <SelectItem value="missing-product">{t("product-names.missingArabicProductName")}</SelectItem>
                <SelectItem value="missing-category">{t("product-names.missingArabicCategory")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchField
              value={catalogSearch}
              onValueChange={setCatalogSearch}
              placeholder={
                language === "ar"
                  ? "بحث بالعربي أو الإنجليزي أو الرمز..."
                  : language === "fr"
                    ? t("product-names.rechercherEnFranAis")
                    : t("product-names.searchEnglishArabicOr")
              }
              wrapperClassName="min-w-[220px] flex-1 sm:w-80 sm:flex-none"
              className="h-9 rounded-md border-border bg-white/90 text-sm dark:bg-card"
              dir="auto"
            />
            {isAdmin && recordChanges.canCreate("POST", API.factory.categories.path) && (
              <BilingualCategoryButton setCategoryDialogOpen={setCategoryDialogOpen} language={language} />
            )}
          </div>
        </div>
      </div>

      <BaleProductsContent
        key={JSON.stringify([selectedCompany?.id, selectedCompany?.role, language])}
        catalogView={{ language, search: requestSearch, translationFilter }}
        embedded={embedded}
      />
      {isAdmin && recordChanges.allowed && <BaleProductArabicEditBridge />}

      <FormDialog
        open={categoryDialogOpen}
        onOpenChange={setCategoryDialogOpen}
        title={t("product-names.createBilingualCategory")}
        description={t("product-names.englishAndArabicAre")}
        contentClassName="max-w-lg"
        form={categoryForm}
        resetValues={() => categoryForm.getValues()}
        onSubmit={(values) => createCategoryMutation.mutateAsync(values)}
        submit={{
          label: t("product-names.createCategory"),
          pendingLabel: t("product-names.creating"),
          disabled: !categoryForm.watch("categoryNameEn").trim(),
        }}
        cancel={{ label: t("product-names.cancel") }}
        pending={createCategoryMutation.isPending}
        submitKey="none"
        otherErrors="caller"
      >
        <div className="space-y-4" dir="ltr">
          <FormTextField
            control={categoryForm.control}
            name="categoryNameEn"
            label={t("product-names.categoryNameEnglish")}
          />
          <FormTextField
            control={categoryForm.control}
            name="categoryNameAr"
            label="اسم الفئة — العربية"
            inputProps={{ dir: "rtl" }}
          />
        </div>
      </FormDialog>
    </div>
  );
}

function BilingualCategoryButton({
  setCategoryDialogOpen,
  language,
}: {
  setCategoryDialogOpen: Dispatch<SetStateAction<boolean>>;
  language: string;
}) {
  const { t } = useModuleTranslation(productNamesCatalog);
  return (
    <Button type="button" variant="outline" onClick={() => setCategoryDialogOpen(true)}>
      <Plus className="h-3.5 w-3.5 me-1.5" />
      {language === "ar"
        ? "فئة ثنائية اللغة"
        : language === "fr"
          ? t("product-names.catGorieMultilingue")
          : t("product-names.bilingualCategory")}
    </Button>
  );
}
