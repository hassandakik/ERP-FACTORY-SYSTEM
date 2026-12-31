import { partnerNameIn } from "@shared/partnerName";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import { useModuleTranslation, type ModuleCatalog } from "@/i18n/moduleCatalog";

/**
 * A module's texts, with the partner name the reports show beside prices and
 * profits ("Hassan's Profit") as the {partner} parameter of those texts. The
 * name is set per company in Settings > Companies; without one the texts say
 * "Partner's Profit".
 */
export function usePartnerTexts<K extends string>(catalog: ModuleCatalog<K>) {
  const texts = useModuleTranslation(catalog);
  const partner = { partner: partnerNameIn(useOptionalCompany()?.selectedCompany, texts.language) };
  return { ...texts, partner };
}

/** Only the {partner} parameter, for code that reads its texts elsewhere. */
export function usePartnerName(): { partner: string } {
  return usePartnerTexts(salesReportCatalog).partner;
}
