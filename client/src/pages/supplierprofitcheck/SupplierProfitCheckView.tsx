import { SURFACE_CLASS } from "@/components/pageLook";
import { BarChart2, Loader2 } from "lucide-react";
import { SupplierProfitCheckDialogs } from "./SupplierProfitCheckDialogs";
import { SupplierProfitCheckFilters } from "./SupplierProfitCheckFilters";
import { SupplierProfitCheckSetup } from "./SupplierProfitCheckSetup";
import { SupplierProfitCheckTable } from "./SupplierProfitCheckTable";
import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

export function SupplierProfitCheckView({ model, embedded = false }: { model: ProfitModel; embedded?: boolean }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="h-full overflow-y-auto bg-background">
      <div className="max-w-full space-y-4 p-4">
        <SupplierProfitCheckSetup model={model} embedded={embedded} />
        {model.loaded && (
          <section className={SURFACE_CLASS}>
            <SupplierProfitCheckFilters model={model} />
            <SupplierProfitCheckTable model={model} />
          </section>
        )}
        {!model.supplierId && (
          <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
            <div className="p-5 rounded-2xl bg-muted/60">
              <BarChart2 className="w-10 h-10 text-muted-foreground opacity-50" />
            </div>
            <div>
              <p className="font-semibold text-base">{t("supplierprofitcheck.selectASupplierTo")}</p>
              <p className="text-sm text-muted-foreground mt-1">{t("supplierprofitcheck.chooseASupplierFrom")}</p>
            </div>
          </div>
        )}
        {model.isLoading && (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("supplierprofitcheck.calculatingProfitability")}</p>
          </div>
        )}
      </div>
      <SupplierProfitCheckDialogs model={model} />
    </div>
  );
}
