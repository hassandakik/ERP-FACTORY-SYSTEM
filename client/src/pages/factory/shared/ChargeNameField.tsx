import type { Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function ChargeNameField({
  chargeName,
  setChargeName,
}: {
  chargeName: string;
  setChargeName: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Input
      value={chargeName}
      onChange={(e) => setChargeName(e.target.value)}
      placeholder={t("factory-sales.chargeName")}
      data-testid="input-charge-name"
    />
  );
}
