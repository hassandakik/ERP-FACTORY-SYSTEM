import { ScanLine } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { barcodelookupCatalog } from "@/i18n/catalog/barcodelookup";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { BarcodeLookupView } from "./BarcodeLookupView";
import { useBarcodeLookupModel } from "./useBarcodeLookupModel";

/** `embedded`: rendered as a Bale Explorer tab, whose PageHeader already titles the page. */
export default function BarcodeLookup({ embedded = false }: { embedded?: boolean }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  const model = useBarcodeLookupModel();
  if (embedded) return <BarcodeLookupView model={model} />;
  return (
    <>
      <div className="px-3 pt-4 sm:px-5 sm:pt-5">
        <PageHeader title={t("barcodelookup.baleLookup")} icon={<ScanLine className="h-5 w-5" />} />
      </div>
      <BarcodeLookupView model={model} />
    </>
  );
}
