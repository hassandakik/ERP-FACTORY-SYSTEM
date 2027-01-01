import { formatQuantity, formatCount, formatNumber } from "@/lib/format";
import { Label } from "@/components/ui/label";
import type { SelectedLine, SelectedTotals } from "./customerLoadingTypes";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

interface CustomerLoadingProformaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerName?: string;
  proformaName: string;
  onProformaNameChange: (value: string) => void;
  destination: string;
  onDestinationChange: (value: string) => void;
  lines: SelectedLine[];
  totals: SelectedTotals;
  isPending: boolean;
  onCreate: () => void;
}

export function CustomerLoadingProformaDialog({
  open,
  onOpenChange,
  customerName,
  proformaName,
  onProformaNameChange,
  destination,
  onDestinationChange,
  lines,
  totals,
  isPending,
  onCreate,
}: CustomerLoadingProformaDialogProps) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const form = useLinkedDialogForm({ proformaName, destination });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("factory-stock.reviewProforma")}
      description={t("factory-stock.creatingThisProformaDoes")}
      onSubmit={onCreate}
      submit={{
        disabled: !proformaName.trim() || !destination.trim(),
        label: t("factory-stock.createProforma"),
        pendingLabel: t("factory-stock.createProforma"),
      }}
      pending={isPending}
      cancel={{ label: t("factory-stock.back") }}
      otherErrors="caller"
      contentClassName="max-h-[90vh] max-w-5xl overflow-auto"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label>{t("factory-stock.customer")}</Label>
          <div className="mt-1 rounded-md border bg-muted/30 px-3 py-2 text-sm font-medium">{customerName}</div>
        </div>
        <FormTextField
          control={form.control}
          name="proformaName"
          label={t("factory-stock.proformaName")}
          onValueChange={onProformaNameChange}
        />
      </div>
      <div>
        <FormTextField
          control={form.control}
          name="destination"
          label={t("factory-stock.destination")}
          required
          onValueChange={onDestinationChange}
          inputProps={{ placeholder: t("factory-stock.eGLShi"), list: "customer-loading-destinations" }}
        />
        <datalist id="customer-loading-destinations">
          <option value="L'SHI" />
          <option value="MALI" />
          <option value="KINSHASA" />
        </datalist>
      </div>
      <div className="overflow-auto rounded-md border">
        <MobileCardsTable className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="px-3 py-2 text-start">{t("factory-stock.product")}</th>
              <th className="px-3 py-2 text-end">{t("factory-stock.qty")}</th>
              <th className="px-3 py-2 text-end">KG</th>
              <th className="px-3 py-2 text-end">{t("factory-stock.price")}</th>
              <th className="px-3 py-2 text-end">{t("factory-stock.total2")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.product.id} className="border-t">
                <td className="px-3 py-2">
                  <div className="font-medium">{line.product.name}</div>
                  <div className="text-xs text-muted-foreground">{line.product.articleCode || line.product.code}</div>
                </td>
                <td className="px-3 py-2 text-end tabular-nums">{line.quantity}</td>
                <td className="px-3 py-2 text-end tabular-nums">{formatQuantity(line.totalKg, 1)}</td>
                <td className="px-3 py-2 text-end tabular-nums">{formatNumber(line.pricePerBale)}</td>
                <td className="px-3 py-2 text-end font-medium tabular-nums">{formatNumber(line.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/40 font-semibold">
              <td className="px-3 py-2">{t("factory-stock.grandTotal")}</td>
              <td className="px-3 py-2 text-end">{formatCount(totals.quantity)}</td>
              <td className="px-3 py-2 text-end">{formatQuantity(totals.kg, 1)}</td>
              <td></td>
              <td className="px-3 py-2 text-end">{formatNumber(totals.amount)}</td>
            </tr>
          </tfoot>
        </MobileCardsTable>
      </div>
    </FormDialog>
  );
}
