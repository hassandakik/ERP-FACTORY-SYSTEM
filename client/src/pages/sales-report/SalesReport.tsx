import { isHiddenPage } from "@shared/hiddenPages";
import { useEffect } from "react";
import { Link } from "wouter";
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

  return (
    <div className="min-w-0">
      {selectedCompany?.companyType !== "retail" && (
        <nav
          aria-label={t("sales-report.relatedSalesReports")}
          className="flex flex-wrap items-center gap-5 sm:px-6 sm:pt-4"
        >
          <Link
            href="/stock-in-sales-report"
            className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-primary"
            data-testid="link-sales-report-stock-in-sales"
          >
            {t("sales-report.stockSalesReport")}
          </Link>
          {selectedCompany?.companyType === "erp" && (
            <>
              <Link
                href="/stock-summary-profitability"
                className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-primary"
                data-testid="link-sales-report-stock-summary"
              >
                {t("sales-report.stockSummaryProfitability")}
              </Link>
              {!isHiddenPage("/item-market-analysis") && (
                <Link
                  href="/item-market-analysis"
                  className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-primary"
                  data-testid="link-sales-report-market-analysis"
                >
                  {t("sales-report.marketPriceAnalysis")}
                </Link>
              )}
            </>
          )}
        </nav>
      )}
      <SalesReportLegacy />
    </div>
  );
}
