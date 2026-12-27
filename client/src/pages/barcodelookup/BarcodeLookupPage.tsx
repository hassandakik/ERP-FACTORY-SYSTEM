import { ScanLine } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import BarcodeLookup from "./BarcodeLookup";

/** Bale Lookup as its own page. The Bale Explorer hub shows BarcodeLookup under its own header instead. */
export default function BarcodeLookupPage() {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <>
      <div className="px-3 pt-4 sm:px-5 sm:pt-5">
        <PageHeader title={t("barcodelookup.baleLookup")} icon={<ScanLine className="h-5 w-5" />} />
      </div>
      <BarcodeLookup />
    </>
  );
}
