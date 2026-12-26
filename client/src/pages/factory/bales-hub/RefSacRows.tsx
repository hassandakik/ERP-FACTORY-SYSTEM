import { ErrorText } from "@/components/error-help/ErrorText";
import { useState, type FormEvent } from "react";
import { ZodError } from "zod";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";

import { formatKg, formatQuantity } from "@/lib/formatNumber";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import {
  refSacPriceBody,
  refSacVoidBody,
  type RefSacPage,
  type RefSacPrice,
  type RefSacRow,
  type RefSacVoid,
} from "@shared/factoryRefSacContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

/** A refused field explains itself; a ZodError's own message is raw JSON. */
function refSacErrorText(err: unknown): string {
  const refused = err instanceof ZodError ? err.issues[0]?.message : undefined;
  return refused ?? (err instanceof Error ? err.message : factoryStockText("factory-stock.unableToUpdateRef"));
}

type Props = {
  companyId: number;
  data: RefSacPage;
  canManage: boolean;
  pending: boolean;
  selectedReferences: string[];
  onSelectReference: (reference: string, checked: boolean) => void;
  onPrint: (reference: string) => void;
  onPrice: (id: number, body: RefSacPrice) => Promise<void>;
  onVoid: (id: number, body: RefSacVoid) => Promise<void>;
};

export function RefSacRows({
  companyId,
  data,
  canManage,
  pending,
  selectedReferences,
  onSelectReference,
  onPrint,
  onPrice,
  onVoid,
}: Props) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const [action, setAction] = useState<{ row: RefSacRow; mode: "price" | "void" } | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const start = (row: RefSacRow, mode: "price" | "void") => {
    setAction({ row, mode });
    setValue(mode === "price" ? row.sellingPrice : "");
    setError("");
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || pending || !canManage) return;
    setError("");
    try {
      if (action.mode === "price") {
        const body = refSacPriceBody.parse({
          expectedCompanyId: companyId,
          sellingPrice: value,
          expectedSellingPrice: action.row.sellingPrice,
        });
        await onPrice(action.row.id, body);
      } else {
        const body = refSacVoidBody.parse({ expectedCompanyId: companyId, reason: value });
        await onVoid(action.row.id, body);
      }
      setAction(null);
    } catch (err) {
      setError(refSacErrorText(err));
    }
  }

  return (
    <section className="space-y-3" aria-label={t("factory-stock.generatedRefSacs")}>
      <h3 className="font-semibold">{t("factory-stock.generatedSacks")}</h3>
      {canManage && action && (
        <form onSubmit={(event) => void submit(event)} className="space-y-3 rounded-lg border p-3">
          <h4 className="font-medium">
            {action.mode === "price" ? t("factory-stock.editSellingPrice") : t("factory-stock.voidSack")} —{" "}
            {action.row.referenceNumber}
          </h4>
          {action.mode === "void" && (
            <p className="text-sm text-muted-foreground">
              {tNode("factory-stock.thisReturnsToThe", { weightKg: formatKg(action.row.weightKg, 3, 3) })}
            </p>
          )}
          <div className="space-y-1">
            <Label htmlFor="ref-sac-action-value">
              {action.mode === "price"
                ? t("factory-stock.newSellingPrice", { currencyCode: String(action.row.currencyCode) })
                : t("factory-stock.reasonForVoiding")}
            </Label>
            <Input
              id="ref-sac-action-value"
              className="h-11 text-base"
              required
              disabled={pending}
              maxLength={action.mode === "void" ? 500 : 21}
              inputMode={action.mode === "price" ? "decimal" : "text"}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          {error && (
            <ErrorText role="alert" className="break-words text-sm text-destructive">
              {error}
            </ErrorText>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              className="min-h-11"
              variant={action.mode === "void" ? "destructive" : "default"}
              disabled={pending}
            >
              {action.mode === "price" ? t("factory-stock.savePrice") : t("factory-stock.confirmVoidAndRestore")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              variant="outline"
              disabled={pending}
              onClick={() => setAction(null)}
            >
              {t("factory-stock.cancel")}
            </Button>
          </div>
        </form>
      )}
      <DataTable
        columns={[
          canManage && {
            id: "select",
            header: t("factory-stock.select2"),
            phone: "field",
            cell: (row) => (
              <Checkbox
                aria-label={t("factory-stock.select3", { referenceNumber: String(row.referenceNumber) })}
                disabled={pending || !!row.voidedAt || row.soldSaleId != null}
                checked={!row.voidedAt && row.soldSaleId == null && selectedReferences.includes(row.referenceNumber)}
                onCheckedChange={(checked) => onSelectReference(row.referenceNumber, checked === true)}
              />
            ),
          },
          {
            id: "reference",
            header: t("factory-stock.reference"),
            className: "font-medium",
            phone: "title",
            cell: (row) => row.referenceNumber,
          },
          { id: "kg", header: "KG", numeric: true, cell: (row) => formatQuantity(row.weightKg, 3, 3) },
          {
            id: "sellingPrice",
            header: t("factory-stock.sellingPrice"),
            numeric: true,
            cell: (row) =>
              formatMoneyDisplay(row.sellingPrice, {
                currency: row.currencyCode,
                showCurrencyCode: row.currencyCode !== "USD",
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }),
          },
          {
            id: "status",
            header: t("factory-stock.status"),
            cell: (row) => {
              return row.voidedAt ? (
                <StatusBadge status="cancelled" label={t("factory-stock.voided")} />
              ) : row.soldSaleId != null ? (
                <StatusBadge status="sold" label={t("factory-stock.soldPos", { soldSaleId: String(row.soldSaleId) })} />
              ) : (
                <StatusBadge status="available" />
              );
            },
          },
          canManage && {
            id: "actions",
            header: t("factory-stock.actions"),
            phone: "actions",
            cell: (row) =>
              !row.voidedAt &&
              row.soldSaleId == null && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() => onPrint(row.referenceNumber)}
                  >
                    {t("factory-stock.printLabel")}
                  </Button>
                  <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => start(row, "price")}>
                    {t("factory-stock.editPrice")}
                  </Button>
                  <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => start(row, "void")}>
                    {t("factory-stock.void")}
                  </Button>
                </div>
              ),
          },
        ]}
        rows={data.rows}
        rowKey={(row) => row.id}
        emptyMessage={t("factory-stock.noRefSacsGenerated")}
        scrollLabel={t("factory-stock.refSacStockAnd")}
      />
    </section>
  );
}
