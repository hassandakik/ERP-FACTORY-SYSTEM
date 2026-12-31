import { partnerNameIn } from "@shared/partnerName";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

/**
 * The partner name the reports show beside prices and profits ("Hassan's
 * Profit"), as the {partner} parameter of those texts. It is set per company in
 * Settings > Companies; without one the texts say "Partner's Profit".
 */
export function usePartnerName(): { partner: string } {
  const { language } = useModuleTranslation(salesReportCatalog);
  return { partner: partnerNameIn(useOptionalCompany()?.selectedCompany, language) };
}
