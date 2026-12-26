import type { LookupLabelPrint } from "@/pages/barcodelookup/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { CheckCircle2, Package } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { BaleStatusBadge } from "./components/BaleStatusBadge";
import type { ArticleLookupResult, SearchMode } from "./types";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { articleReferenceColumns } from "./articleReferenceColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, BarcodelookupMessage } from "@/i18n/catalog/barcodelookup";

type BarcodeArticleResultsRow = {
  labelPrint: LookupLabelPrint;
  baleStatus: string | null;
  isDeleted: boolean;
};

interface BarcodeArticleResultsProps {
  articleResult: ArticleLookupResult;
  searchValue: string;
  setSearchMode: (mode: SearchMode) => void;
  setSearchValue: (value: string) => void;
  lookupReference: (referenceNumber: string) => void;
  lookupProduct: (productId: number, name: string) => void;
  smartNum: (value: string | number) => string;
}

const REFERENCE_NO_COLUMN: DataTableColumn<BarcodeArticleResultsRow> = {
  id: "referenceNo",
  header: <BarcodelookupMessage k="barcodelookup.referenceNo" />,
  className: ({ isDeleted }) => `font-mono font-medium ${isDeleted ? "text-muted-foreground line-through" : ""}`,
  cell: ({ labelPrint }) => labelPrint.referenceNumber,
};

const PRINTED_AT_TO_SCANNED_COLUMNS: DataTableColumn<BarcodeArticleResultsRow>[] = [
  {
    id: "printedAt",
    header: <BarcodelookupMessage k="barcodelookup.printed" />,
    className: "text-sm text-muted-foreground",
    cell: ({ labelPrint }) =>
      labelPrint.printedAt
        ? (labelPrint.printedAt instanceof Date
            ? labelPrint.printedAt
            : new Date(labelPrint.printedAt)
          ).toLocaleDateString()
        : "—",
  },
  {
    id: "status",
    header: <BarcodelookupMessage k="barcodelookup.status" />,
    cell: ({ baleStatus }) => {
      return baleStatus ? (
        <BaleStatusBadge status={baleStatus} />
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      );
    },
  },
  {
    id: "scanned",
    header: <BarcodelookupMessage k="barcodelookup.scanned" />,
    cell: ({ labelPrint }) => {
      return labelPrint.scannedAt ? (
        <Badge variant="default" className="gap-1">
          <CheckCircle2 className="h-3 w-3" /> <BarcodelookupMessage k="barcodelookup.scanned" />
        </Badge>
      ) : (
        <Badge variant="outline">
          <BarcodelookupMessage k="barcodelookup.notScanned" />
        </Badge>
      );
    },
  },
];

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
    t("barcodelookup.references")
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
        <DataTable
          columns={[
            REFERENCE_NO_COLUMN,
            {
              id: "approxWeightKg",
              header: t("barcodelookup.approxWeightKg"),
              className: "font-mono",
              cell: ({ labelPrint }) => smartNum(labelPrint.approxWeightKg),
            },
            ...PRINTED_AT_TO_SCANNED_COLUMNS,
          ]}
          rows={referenceRules.filteredRows.map((labelPrint) => {
            const baleStatus = labelPrint.baleStatus ?? null;
            const isDeleted = baleStatus === "DELETED" || baleStatus === "REMOVED";
            return { labelPrint, baleStatus, isDeleted };
          })}
          rowKey={({ labelPrint }) => labelPrint.id}
          emptyMessage={referenceRules.noMatches ? t("barcodelookup.noReferencesMatch") : undefined}
          onRowClick={({ labelPrint }) => {
            setSearchMode("reference");
            setSearchValue(labelPrint.referenceNumber);
            lookupReference(labelPrint.referenceNumber);
          }}
          rowProps={({ labelPrint }) => ({
            className: "transition-colors hover:bg-blue-50/70 dark:hover:bg-blue-500/10",
            "data-testid": `row-label-${labelPrint.id}`,
          })}
        />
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
