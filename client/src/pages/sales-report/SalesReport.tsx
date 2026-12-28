import { useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/contexts/CompanyContext";
import SalesReportLegacy from "./SalesReportLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

declare global {
  // Compatibility binding for the pre-existing Sales Report implementation.
  // The legacy module references selectedCompany directly in its stock-item query key.
  // This wrapper supplies the live CompanyContext value until that large page is split safely.
  var selectedCompany: ReturnType<typeof useCompany>["selectedCompany"] | undefined;
}

export default function SalesReport() {
  const { t } = useModuleTranslation(salesReportCatalog);
  const { selectedCompany } = useCompany();
  globalThis.selectedCompany = selectedCompany;

  useEffect(
    () => () => {
      if (globalThis.selectedCompany === selectedCompany) {
        globalThis.selectedCompany = undefined;
      }
    },
    [selectedCompany]
  );

  const companyType = selectedCompany?.companyType;
  return (
    <SalesReportLegacy
      relatedReports={
        companyType === "retail" ? undefined : (
          <>
            <Button variant="outline" asChild>
              <Link href="/stock-in-sales-report" data-testid="link-sales-report-stock-in-sales">
                {t("sales-report.stockSalesReport")}
              </Link>
            </Button>
            {companyType === "erp" && (
              <Button variant="outline" asChild>
                <Link href="/item-market-analysis" data-testid="link-sales-report-market-analysis">
                  {t("sales-report.marketPriceAnalysis")}
                </Link>
              </Button>
            )}
          </>
        )
      }
    />
  );
}
