import { CheckCircle2, Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BaleStatusBadge } from "./components/BaleStatusBadge";
import type { ArticleLookupResult, SearchMode } from "./types";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { articleReferenceColumns } from "./articleReferenceColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, BarcodelookupMessage } from "@/i18n/catalog/barcodelookup";

interface BarcodeArticleResultsProps {
  articleResult: ArticleLookupResult;
  searchValue: string;
  setSearchMode: (mode: SearchMode) => void;
  setSearchValue: (value: string) => void;
  lookupReference: (referenceNumber: string) => void;
  lookupProduct: (productId: number, name: string) => void;
  smartNum: (value: string | number) => string;
}

export function BarcodeArticleResults({
  articleResult,
  searchValue,
  setSearchMode,
  setSearchValue,
  lookupReference,
  lookupProduct,
  smartNum,
}: BarcodeArticleResultsProps) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const companyId = useOptionalCompany()?.selectedCompany?.id;
  const referenceRules = useToolbarColumnRules(
    articleResult.labelPrints,
    articleReferenceColumns,
    JSON.stringify(["barcode-article-references", companyId, articleResult.product?.id ?? searchValue]),
    "barcode-article-references",
    "References"
  );
  if (articleResult.matchingProducts?.length) {
    return (
      <div className="space-y-2 rounded-2xl border border-indigo-200/80 p-4 dark:border-indigo-400/25">
        <p className="text-sm font-semibold">{t("barcodelookup.selectMatchingItem")}</p>
        {articleResult.matchingProducts.map((item) => (
          <Button
            key={item.id}
            variant="outline"
            className="h-auto w-full justify-start whitespace-normal text-start"
            onClick={() => lookupProduct(item.id, item.name)}
          >
            {item.name} — {item.articleCode || item.code}
          </Button>
        ))}
      </div>
    );
  }

  if (!articleResult.product && articleResult.labelPrints.length === 0) {
    return (
      <div className="rounded-2xl border border-blue-200/70 bg-blue-50/60 p-8 text-center text-sm text-muted-foreground shadow-sm dark:border-blue-400/25 dark:bg-slate-900/65">
        {tNode("barcodelookup.noProductBalesFound", { searchValue: <span className="font-mono">{searchValue}</span> })}
      </div>
    );
  }

  const product = articleResult.product;

  return (
    <div className="overflow-hidden rounded-2xl border border-indigo-200/80 bg-white shadow-[0_12px_38px_-24px_rgba(30,64,175,0.35)] dark:border-indigo-400/25 dark:bg-card">
      {product ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-blue-50 px-4 py-4 dark:border-indigo-300/20 dark:bg-card sm:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-bold text-base">{product.name}</span>
            <Badge variant={product.active ? "default" : "secondary"} className="text-xs">
              {product.active ? t("barcodelookup.active") : t("barcodelookup.inactive")}
            </Badge>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <div>
              <span className="text-xs text-muted-foreground uppercase tracking-wide me-1.5">
                {t("barcodelookup.articleCode")}
              </span>
              <span className="font-mono font-semibold">{product.articleCode || product.code}</span>
            </div>
            <ReferencesSection articleResult={articleResult} />
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-blue-50 px-4 py-4 dark:border-indigo-300/20 dark:bg-card sm:px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-bold text-base font-mono">{searchValue}</span>
            <Badge variant="outline" className="text-xs">
              {t("barcodelookup.unregisteredProduct")}
            </Badge>
          </div>
          <div className="text-sm">
            <span className="text-xs text-muted-foreground uppercase tracking-wide me-1.5">
              {t("barcodelookup.references")}
            </span>
            <span className="font-semibold font-mono">{articleResult.labelPrints.length.toLocaleString()}</span>
          </div>
        </div>
      )}

      {referenceRules.controls && <div className="px-4 pt-3">{referenceRules.controls}</div>}
      {articleResult.labelPrints.length > 0 ? (
        <Table mobileLayout="cards">
          {renderTableHeader()}
          <TableBody>
            {referenceRules.noMatches && (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                  {t("barcodelookup.noReferencesMatch")}
                </TableCell>
              </TableRow>
            )}
            {referenceRules.filteredRows.map((labelPrint) => {
              const baleStatus = labelPrint.baleStatus ?? null;
              const isDeleted = baleStatus === "DELETED" || baleStatus === "REMOVED";
              return (
                <TableRow
                  key={labelPrint.id}
                  className="cursor-pointer transition-colors hover:bg-blue-50/70 dark:hover:bg-blue-500/10"
                  data-testid={`row-label-${labelPrint.id}`}
                  onClick={() => {
                    setSearchMode("reference");
                    setSearchValue(labelPrint.referenceNumber);
                    lookupReference(labelPrint.referenceNumber);
                  }}
                >
                  <TableCell
                    className={`font-mono font-medium ${isDeleted ? "text-muted-foreground line-through" : ""}`}
                  >
                    {labelPrint.referenceNumber}
                  </TableCell>
                  <TableCell className="font-mono">{smartNum(labelPrint.approxWeightKg)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {labelPrint.printedAt
                      ? (labelPrint.printedAt instanceof Date
                          ? labelPrint.printedAt
                          : new Date(labelPrint.printedAt)
                        ).toLocaleDateString()
                      : "—"}
                  </TableCell>
                  <TableCell>
                    {baleStatus ? (
                      <BaleStatusBadge status={baleStatus} />
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {labelPrint.scannedAt ? (
                      <Badge variant="default" className="gap-1">
                        <CheckCircle2 className="h-3 w-3" /> {t("barcodelookup.scanned")}
                      </Badge>
                    ) : (
                      <Badge variant="outline">{t("barcodelookup.notScanned")}</Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <div className="px-4 py-8 text-center text-sm text-muted-foreground">{t("barcodelookup.noBaleReferences")}</div>
      )}
    </div>
  );
}

function ReferencesSection({ articleResult }: { articleResult: BarcodeArticleResultsProps["articleResult"] }) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <div>
      <span className="text-xs text-muted-foreground uppercase tracking-wide me-1.5">
        {t("barcodelookup.references")}
      </span>
      <span className="font-semibold font-mono">{articleResult.labelPrints.length.toLocaleString()}</span>
    </div>
  );
}

function renderTableHeader() {
  return (
    <TableHeader className="sticky top-0 z-30 border-b-2 border-blue-200 bg-muted dark:border-blue-500/20">
      <TableRow>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <BarcodelookupMessage k="barcodelookup.referenceNo" />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <BarcodelookupMessage k="barcodelookup.approxWeightKg" />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <BarcodelookupMessage k="barcodelookup.printed" />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <BarcodelookupMessage k="barcodelookup.status" />
        </TableHead>
        <TableHead className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          <BarcodelookupMessage k="barcodelookup.scanned" />
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
