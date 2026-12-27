// Extracted from ./FactoryCustomerStatement.tsx to keep that module under the source-size cap.
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2 } from "lucide-react";
import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { labelled } from "../shared/factoryA11yProps";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
export { FactoryCustomerPriceListTab } from "./FactoryCustomerPriceListTab";

/** Header of the row-actions column, named for screen readers. */
function ActionsHead() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableHead className="w-[50px] py-2">
      <span className="sr-only">{t("factory-sales.actions")}</span>
    </TableHead>
  );
}

export function FactoryCustomerStatementSection({
  deletePriceMutation,
  handleSavePrices,
  newCode,
  newPrice,
  priceDestination,
  priceDestinationsQuery,
  priceEdits,
  priceListQuery,
  recordChanges,
  savePricesMutation,
  setNewCode,
  setNewPrice,
  setPriceEdits,
}: Pick<
  ReturnType<typeof useFactoryCustomerStatementState>,
  | "deletePriceMutation"
  | "handleSavePrices"
  | "newCode"
  | "newPrice"
  | "priceDestination"
  | "priceDestinationsQuery"
  | "priceEdits"
  | "priceListQuery"
  | "recordChanges"
  | "savePricesMutation"
  | "setNewCode"
  | "setNewPrice"
  | "setPriceEdits"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const renderButton = () => (
    <Button
      variant="ghost"
      size="icon"
      onClick={handleSavePrices}
      disabled={
        !priceDestination ||
        !newCode.trim() ||
        !newPrice ||
        savePricesMutation.isPending ||
        deletePriceMutation.isPending
      }
      {...labelled(t("factory-sales.add"), "button-add-price")}
    >
      <Plus className="h-4 w-4" />
    </Button>
  );
  return (
    <div className="rounded-xl border overflow-hidden">
      <Table mobileLayout="cards">
        <ArticleCodeTableHeader />
        <TableBody>
          {!priceDestination || priceDestinationsQuery.isLoading ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                {t("factory-sales.selectADestinationTo")}
              </TableCell>
            </TableRow>
          ) : priceListQuery.isError ? (
            <TableRow>
              <TableCell colSpan={5} role="alert" className="text-center text-destructive py-6">
                {t("factory-sales.failedToLoadPrices")}
              </TableCell>
            </TableRow>
          ) : priceListQuery.isLoading ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center py-6">
                <Skeleton className="h-4 w-48 mx-auto" />
              </TableCell>
            </TableRow>
          ) : (priceListQuery.data ?? []).length === 0 && !newCode ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-8" data-testid="text-no-prices">
                {t("factory-sales.noAgreedPricesFor")}
              </TableCell>
            </TableRow>
          ) : (
            (priceListQuery.data ?? []).map((entry) => (
              <TableRow key={entry.article_code} data-testid={`row-price-${entry.article_code}`}>
                <TableCell
                  className="font-mono text-sm font-medium"
                  data-testid={`text-price-code-${entry.article_code}`}
                >
                  {entry.article_code}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{entry.item_name || "-"}</TableCell>
                <TableCell className="text-end">
                  <NumericInput
                    step="0.01"
                    min="0"
                    value={
                      priceEdits[entry.article_code] !== undefined
                        ? priceEdits[entry.article_code]
                        : entry.price_per_bale
                    }
                    onChange={(e) => setPriceEdits((prev) => ({ ...prev, [entry.article_code]: e.target.value }))}
                    readOnly={!recordChanges.allowed}
                    title={recordChanges.reason ?? undefined}
                    onBlur={() => {
                      if (
                        recordChanges.allowed &&
                        priceEdits[entry.article_code] !== undefined &&
                        !savePricesMutation.isPending
                      ) {
                        handleSavePrices();
                      }
                    }}
                    className="w-32 ms-auto text-end font-mono"
                    {...labelled(t("factory-sales.pricePerBale"), `input-price-${entry.article_code}`)}
                  />
                </TableCell>
                <TableCell className="text-end text-xs text-muted-foreground whitespace-nowrap">
                  {entry.updated_at ? formatDate(entry.updated_at) : "-"}
                </TableCell>
                <TableCell>
                  {recordChanges.allowed && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive"
                      onClick={voidAsync(async () => {
                        if (await confirmDestructive(t("factory-sales.delete")))
                          deletePriceMutation.mutate({
                            articleCode: entry.article_code,
                            destination: priceDestination,
                          });
                      })}
                      disabled={!priceDestination || deletePriceMutation.isPending || savePricesMutation.isPending}
                      {...labelled(
                        t("factory-sales.delete3", { article_code: String(entry.article_code) }),
                        `button-delete-price-${entry.article_code}`
                      )}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
          {/* Add new row */}
          {recordChanges.allowed && (
            <TableRow data-testid="row-add-price">
              <TableCell>
                <Input
                  placeholder={t("factory-sales.articleCode2")}
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="font-mono"
                  {...labelled(t("factory-sales.articleCode"), "input-new-price-code")}
                />
              </TableCell>
              <TableCell />
              <TableCell className="text-end">
                <NumericInput
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="w-32 ms-auto text-end font-mono"
                  {...labelled(t("factory-sales.pricePerBale"), "input-new-price-value")}
                />
              </TableCell>
              <TableCell />
              <TableCell>{renderButton()}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function ArticleCodeTableHeader() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableHeader className="sticky top-0 z-30">
      <TableRow className="bg-muted border-b-2 border-border/60 hover:bg-muted">
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.articleCode")}
        </TableHead>
        <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.name")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.pricePerBale4")}
        </TableHead>
        <TableHead className="text-end text-xs font-semibold uppercase tracking-wide text-muted-foreground py-2">
          {t("factory-sales.lastUpdated")}
        </TableHead>
        <ActionsHead />
      </TableRow>
    </TableHeader>
  );
}
