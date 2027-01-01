// Extracted from ./FactoryCustomerStatement.tsx to keep that module under the source-size cap.
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Plus, Trash2 } from "lucide-react";
import { useFactoryCustomerStatementState } from "./useFactoryCustomerStatementState";
import { labelled } from "../shared/factoryA11yProps";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { type ReactNode } from "react";
export { FactoryCustomerPriceListTab } from "./FactoryCustomerPriceListTab";

type StatementState = ReturnType<typeof useFactoryCustomerStatementState>;
type PriceEntry = NonNullable<StatementState["priceListQuery"]["data"]>[number];
/** A message in place of the prices, one agreed price, or the line that adds a price. */
type PriceRow = { kind: "note"; note: ReactNode } | { kind: "price"; entry: PriceEntry } | { kind: "add" };
type PriceColumn = DataTableColumn<PriceRow>;

const coveredByNote = (row: PriceRow) => (row.kind === "note" ? 0 : 1);

function priceRowProps(row: PriceRow) {
  if (row.kind === "price") return { "data-testid": `row-price-${row.entry.article_code}` };
  return row.kind === "add" ? { "data-testid": "row-add-price" } : {};
}

/** What to say instead of the prices, or null when they can be listed. */
function priceListNote({
  priceDestination,
  priceDestinationsQuery,
  priceListQuery,
  newCode,
  t,
}: Pick<StatementState, "priceDestination" | "priceDestinationsQuery" | "priceListQuery" | "newCode"> & {
  t: typeof factorySalesText;
}): ReactNode {
  if (!priceDestination || priceDestinationsQuery.isLoading) return t("factory-sales.selectADestinationTo");
  if (priceListQuery.isError)
    return (
      <span role="alert" className="text-destructive">
        {t("factory-sales.failedToLoadPrices")}
      </span>
    );
  if (priceListQuery.isLoading) return <Skeleton className="h-4 w-48 mx-auto" />;
  if (!priceListQuery.data?.length && !newCode)
    return <span data-testid="text-no-prices">{t("factory-sales.noAgreedPricesFor")}</span>;
  return null;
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
  const entries = priceListQuery.data ?? [];
  const note = priceListNote({ priceDestination, priceDestinationsQuery, priceListQuery, newCode, t });
  const rows: PriceRow[] = note ? [{ kind: "note", note }] : entries.map((entry) => ({ kind: "price", entry }));
  if (recordChanges.allowed) rows.push({ kind: "add" });
  const pending = savePricesMutation.isPending || deletePriceMutation.isPending;
  return (
    <DataTable
      columns={[
        ...articleColumns(t, newCode, setNewCode),
        {
          id: "price",
          header: t("factory-sales.pricePerBale4"),
          align: "end",
          colSpan: coveredByNote,
          cell: (row) =>
            row.kind === "price" ? (
              <PriceInput
                entry={row.entry}
                handleSavePrices={handleSavePrices}
                priceEdits={priceEdits}
                recordChanges={recordChanges}
                savePricesMutation={savePricesMutation}
                setPriceEdits={setPriceEdits}
              />
            ) : (
              <NumericInput
                step="0.01"
                min="0"
                placeholder="0.00"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="w-32 ms-auto text-end font-mono"
                {...labelled(t("factory-sales.pricePerBale"), "input-new-price-value")}
              />
            ),
        },
        {
          id: "updated",
          header: t("factory-sales.lastUpdated"),
          align: "end",
          className: "text-xs text-muted-foreground whitespace-nowrap",
          colSpan: coveredByNote,
          cell: (row) => row.kind === "price" && (row.entry.updated_at ? formatDate(row.entry.updated_at) : "-"),
        },
        {
          id: "actions",
          header: "",
          label: t("factory-sales.actions"),
          width: "50px",
          phone: "actions",
          colSpan: coveredByNote,
          cell: (row) =>
            row.kind === "add" ? (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleSavePrices}
                disabled={!priceDestination || !newCode.trim() || !newPrice || pending}
                {...labelled(t("factory-sales.add"), "button-add-price")}
              >
                <Plus className="h-4 w-4" />
              </Button>
            ) : (
              row.kind === "price" &&
              recordChanges.allowed && (
                <DeletePriceButton
                  entry={row.entry}
                  deletePriceMutation={deletePriceMutation}
                  priceDestination={priceDestination}
                  disabled={!priceDestination || pending}
                />
              )
            ),
        },
      ]}
      rows={rows}
      rowKey={(row) => (row.kind === "price" ? row.entry.article_code : row.kind)}
      rowProps={priceRowProps}
      wrapperClassName="rounded-xl"
    />
  );
}

function articleColumns(
  t: typeof factorySalesText,
  newCode: StatementState["newCode"],
  setNewCode: StatementState["setNewCode"]
): PriceColumn[] {
  return [
    {
      id: "code",
      header: t("factory-sales.articleCode"),
      phone: "title",
      colSpan: (row) => (row.kind === "note" ? 5 : 1),
      className: (row) =>
        row.kind === "note"
          ? "py-6 text-center text-muted-foreground"
          : row.kind === "price"
            ? "font-mono text-sm font-medium"
            : undefined,
      cellProps: (row) => (row.kind === "price" ? { "data-testid": `text-price-code-${row.entry.article_code}` } : {}),
      cell: (row) =>
        row.kind === "note" ? (
          row.note
        ) : row.kind === "price" ? (
          row.entry.article_code
        ) : (
          <Input
            placeholder={t("factory-sales.articleCode2")}
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            className="font-mono"
            {...labelled(t("factory-sales.articleCode"), "input-new-price-code")}
          />
        ),
    },
    {
      id: "name",
      header: t("factory-sales.name"),
      className: "text-sm text-muted-foreground",
      colSpan: coveredByNote,
      cell: (row) => row.kind === "price" && (row.entry.item_name || "-"),
    },
  ];
}

function PriceInput({
  entry,
  handleSavePrices,
  priceEdits,
  recordChanges,
  savePricesMutation,
  setPriceEdits,
}: { entry: PriceEntry } & Pick<
  StatementState,
  "handleSavePrices" | "priceEdits" | "recordChanges" | "savePricesMutation" | "setPriceEdits"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <NumericInput
      step="0.01"
      min="0"
      value={priceEdits[entry.article_code] !== undefined ? priceEdits[entry.article_code] : entry.price_per_bale}
      onChange={(e) => setPriceEdits((prev) => ({ ...prev, [entry.article_code]: e.target.value }))}
      readOnly={!recordChanges.allowed}
      title={recordChanges.reason ?? undefined}
      onBlur={() => {
        if (recordChanges.allowed && priceEdits[entry.article_code] !== undefined && !savePricesMutation.isPending) {
          handleSavePrices();
        }
      }}
      className="w-32 ms-auto text-end font-mono"
      {...labelled(t("factory-sales.pricePerBale"), `input-price-${entry.article_code}`)}
    />
  );
}

function DeletePriceButton({
  entry,
  deletePriceMutation,
  priceDestination,
  disabled,
}: { entry: PriceEntry; disabled: boolean } & Pick<StatementState, "deletePriceMutation" | "priceDestination">) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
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
      disabled={disabled}
      {...labelled(
        t("factory-sales.delete3", { article_code: String(entry.article_code) }),
        `button-delete-price-${entry.article_code}`
      )}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
