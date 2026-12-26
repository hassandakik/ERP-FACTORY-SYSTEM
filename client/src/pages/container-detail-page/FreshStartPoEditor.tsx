import { useState } from "react";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { StockItemCombobox } from "@/components/vouchers/StockItemCombobox";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { requestId, spPost } from "@/pages/poimport/SpPOImportSpPost";
import type { SpContainerDetail } from "@/pages/containers/types";
import { poSnapshot, poTotals, type PoRow } from "@shared/freshStartPo";
import { fmt2 } from "./useSpContainerDetailViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageText, containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";

type Product = { id: number; name: string; code: string; active: boolean };

/** Row shape only; quantities, prices and products are checked by poTotals, as on the server. */
const poForm = z.object({
  lines: z.array(
    z.object({ id: z.number().nullable(), stockItemId: z.number(), qty: z.string(), unitRateUsd: z.string() })
  ),
});
type PoForm = z.infer<typeof poForm>;

function initialRows(invoice: SpContainerDetail): PoRow[] {
  return invoice.lines.map(({ id, stockItemId, qty, unitRateUsd }) => ({
    id,
    stockItemId: stockItemId ?? 0,
    qty,
    unitRateUsd,
  }));
}

export function FreshStartPoEditor({ invoice }: { invoice: SpContainerDetail }) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const [draft, setDraft] = useState<SpContainerDetail | null>(null);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setDraft(invoice)}>
        {t("container-detail-page.editPo")}
      </Button>
      {draft && <OrderDialog invoice={draft} close={() => setDraft(null)} />}
    </>
  );
}

type Totals = ReturnType<typeof poTotals>;
type Option = { id: number; name: string };

function OrderDialog({ invoice, close }: { invoice: SpContainerDetail; close: () => void }) {
  const { t, tNode } = useModuleTranslation(containerDetailPageCatalog);
  const form = useFormDialogForm<PoForm>(poForm, { lines: initialRows(invoice) });
  const rows = form.watch("lines");
  const setRows = (lines: PoRow[]) => form.setValue("lines", lines, { shouldDirty: true, shouldValidate: true });
  const expected = poSnapshot(invoice, initialRows(invoice));
  const totals = poTotals(invoice, rows);
  const products = useQuery<Product[]>({ queryKey: [API.stockItems.light.path] });
  const options = (products.data ?? [])
    .filter((p) => p.active !== false)
    .map((p) => ({ id: p.id, name: p.code + " · " + p.name }));
  const save = useSavePo(invoice, expected, close);
  const change = (index: number, patch: Partial<PoRow>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      form={form}
      onSubmit={(values) => save.mutateAsync(values.lines)}
      title={<>{tNode("container-detail-page.editPoLabel", { invoiceNumber: invoice.invoiceNumber })}</>}
      description={
        <>{tNode("container-detail-page.enterUsdPricesBefore", { discountPct: Number(invoice.discountPct) })}</>
      }
      submitLabel={t("container-detail-page.savePo")}
      pendingLabel={t("container-detail-page.saving")}
      pending={save.isPending}
      submitDisabled={expected === poSnapshot(invoice, rows) || !totals || !products.data}
      contentClassName="sm:max-w-5xl"
      extraActions={<PoTotalsSummary invoice={invoice} totals={totals} />}
    >
      {products.isError && <p role="alert">{t("container-detail-page.productsCouldNotLoad")}</p>}
      <fieldset disabled={save.isPending} className="min-w-0 space-y-3">
        {rows.map((row, i) => (
          <PoLineRow
            key={row.id ?? "new-" + i}
            invoice={invoice}
            row={row}
            index={i}
            options={options}
            totals={totals}
            onChange={(patch) => change(i, patch)}
            onRemove={() => setRows(rows.filter((_, index) => index !== i))}
          />
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={rows.length >= 100}
          onClick={() => setRows([...rows, { id: null, stockItemId: 0, qty: "1", unitRateUsd: "" }])}
        >
          {t("container-detail-page.addProduct")}
        </Button>
      </fieldset>
    </FormDialog>
  );
}

function useSavePo(invoice: SpContainerDetail, expected: string, close: () => void) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  const { toast } = useToast();
  return useMutation({
    mutationFn: (lines: PoRow[]) =>
      spPost(
        API.sp.goldenCoastFreshStartImport.path,
        { action: "revise-po", containerId: invoice.id, expected, lines },
        requestId()
      ),
    onSuccess: async () => {
      const path = `${API.sp.containers.path}/${invoice.id}`;
      await Promise.all(
        [path, path + "/line-preview", API.sp.containers.path, API.sp.payableReport.path, API.vouchers.root.path].map(
          (key) => queryClient.invalidateQueries({ queryKey: [key] })
        )
      );
      toast({ title: t("container-detail-page.purchaseOrderUpdated"), description: invoice.invoiceNumber });
      close();
    },
  });
}

function PoTotalsSummary({ invoice, totals }: { invoice: SpContainerDetail; totals: Totals }) {
  const { tNode, t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <div className="me-auto text-sm">
      {totals ? (
        <>
          <div>
            {tNode("container-detail-page.qtyItemsCharges", {
              quantity: totals.quantity,
              fmt2: fmt2(totals.items),
              fmt22: fmt2(totals.charges),
            })}
          </div>
          <strong>
            {tNode("container-detail-page.grandTotal", {
              fmt2: fmt2(invoice.invoiceTotalUsd),
              fmt22: fmt2(totals.total),
            })}
          </strong>
        </>
      ) : (
        t("container-detail-page.selectAtLeastOne")
      )}
    </div>
  );
}

interface PoLineRowProps {
  invoice: SpContainerDetail;
  row: PoRow;
  index: number;
  options: Option[];
  totals: Totals;
  onChange: (patch: Partial<PoRow>) => void;
  onRemove: () => void;
}

function PoLineRow({ invoice, row, index: i, options, totals, onChange, onRemove }: PoLineRowProps) {
  const { t, tNode } = useModuleTranslation(containerDetailPageCatalog);
  const selected = options.find((product) => product.id === row.stockItemId);
  const source = invoice.lines.find((line) => line.id === row.id);
  return (
    <div className="grid grid-cols-2 gap-2 border-b pb-3 md:grid-cols-[minmax(0,1fr)_7rem_9rem_8rem_auto] md:items-end">
      <div className="col-span-2 min-w-0 overflow-hidden md:col-span-1">
        <div className="truncate text-xs text-muted-foreground">
          {i + 1}. {selected?.name || source?.description || t("container-detail-page.product")}
        </div>
        <StockItemCombobox
          value={selected ?? null}
          stockItems={options}
          rowIndex={i}
          ariaLabel={containerDetailPageText("container-detail-page.productNumber", { number: i + 1 })}
          onChange={(stockItemId) => onChange({ stockItemId })}
        />
      </div>
      <label className="text-xs">
        {t("container-detail-page.quantity")}
        <Input inputMode="decimal" value={row.qty} onChange={(e) => onChange({ qty: e.target.value })} />
      </label>
      <label className="text-xs">
        {t("container-detail-page.unitPriceUsd")}
        <Input
          inputMode="decimal"
          value={row.unitRateUsd}
          onChange={(e) => onChange({ unitRateUsd: e.target.value })}
        />
      </label>
      <div className="text-end tabular-nums">
        <div className="text-xs text-muted-foreground">
          {tNode("container-detail-page.net", { rate: totals?.lines[i]?.rate ?? "—" })}
        </div>
        {totals ? fmt2(totals.lines[i].amount) : "—"}
      </div>
      <Button
        type="button"
        variant="ghost"
        aria-label={containerDetailPageText("container-detail-page.removeLineNumber", { number: i + 1 })}
        onClick={onRemove}
      >
        {t("container-detail-page.remove")}
      </Button>
    </div>
  );
}
