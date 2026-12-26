import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { navigateQuantity } from "./quantityNavigation";
import { useContext, useMemo, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useCan } from "@/hooks/useCan";
import { Button } from "@/components/ui/button";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { MhdSales } from "./MhdSales";
import { changeLine, proformaBook, review, type Product } from "./mhdOrder";
import { setQuantity } from "./mhdDraftStorage";
import type { useMhdDraft } from "./useMhdDraft";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryText, locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

type Editor = ReturnType<typeof useMhdDraft>;
const field = "h-8 rounded border bg-background px-2";
function useReviewData(scope: string, editor: Editor) {
  const { draft } = editor;
  const products = useQuery<Product[]>({
    queryKey: erpCompanyDataKey(erpEndpoints.balePicker, scope, "mhd-review"),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const view = useContext(MhdSales);
  const codes = view?.data?.sourceCodes;
  const rows = useMemo(() => review(draft, products.data ?? [], codes ?? {}), [draft, products.data, codes]);
  return { products, rows, view };
}
function ReviewRow({ item, editor }: { item: ReturnType<typeof review>[number]; editor: Editor }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { draft, edit } = editor;
  const { line, product, article, issue } = item;
  const patch = (fields: Partial<typeof line>) => edit(changeLine(draft, line, fields));
  return (
    <tr className="border-t">
      <td>
        <input
          aria-label={locationInventoryText("location-inventory.itemCodeStockitemcode", {
            stockItemCode: line.stockItemCode,
          })}
          list="mhd-articles"
          className={field + " w-32"}
          value={line.article ?? article}
          onChange={(e) => patch({ article: e.target.value })}
        />
        {issue && (
          <div className="text-warning-soft-foreground">
            {issue} · {line.stockItemCode}
          </div>
        )}
      </td>
      <td>{product?.name ?? line.stockItemName}</td>
      <td>
        <input
          aria-label={locationInventoryText("location-inventory.quantityStockitemcode", {
            stockItemCode: line.stockItemCode,
          })}
          data-mhd-qty={line.stockItemId}
          onKeyDown={navigateQuantity}
          type="number"
          min={1}
          className={field + " w-24"}
          onFocus={(e) => e.currentTarget.select()}
          value={line.qty}
          onChange={(e) => {
            const qty = Number(e.target.value);
            if (Number.isInteger(qty) && qty > 0 && qty <= 999999999) edit(setQuantity(draft, line, qty));
          }}
        />
        <button className="ms-3 underline" onClick={() => edit(setQuantity(draft, line, 0))}>
          {t("location-inventory.remove")}
        </button>
      </td>
    </tr>
  );
}

export function MhdReview({ editor, scope }: { editor: Editor; scope: string }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  const data = useReviewData(scope, editor);
  const access = useCan("erp.inventory", "export", { legacyAllowed: true, featureKey: "exp_excel" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { draft } = editor;
  const { rows, products } = data;
  const invalid = rows.filter((r) => r.issue).length;
  const ready =
    access.allowed &&
    rows.length > 0 &&
    !invalid &&
    products.isSuccess &&
    !products.isFetching &&
    rows.every((r) => !!data.view?.data?.sourceCodes?.[r.line.stockItemId]);
  async function download() {
    if (!ready || busy) return;
    setBusy(true);
    setMessage("");
    const snapshot = captureCompanyReadSnapshot();
    try {
      if (!(await editor.save())) throw Error(t("location-inventory.saveFailed"));
      const { writeFile } = await import("@/lib/excelHelper");
      const book = await proformaBook(rows);
      await writeFile(
        book,
        (draft.name.trim() || t("location-inventory.proforma")).replace(/[^\w -]/g, "_") + ".xlsx",
        snapshot
      );
      setMessage(t("location-inventory.excelExported"));
    } catch {
      setMessage(t("location-inventory.couldNotSaveAnd"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex-1 min-h-0 overflow-auto p-3 text-xs">
      <fieldset className="min-w-0" disabled={busy}>
        {rows.some((r) => !data.view?.data?.sourceCodes?.[r.line.stockItemId]) && (
          <p role="status">{t("location-inventory.selectCompaniesAndVerify")}</p>
        )}
        {products.isError && (
          <Button size="sm" onClick={() => void products.refetch()}>
            {t("location-inventory.factoryCatalogUnavailableRetry")}
          </Button>
        )}
        <ArticleCodeOptions products={products} />
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <Button size="sm" disabled={!ready || busy} onClick={() => void download()}>
            {t("location-inventory.exportExcel")}
          </Button>
          {!!invalid && <strong>{tNode("location-inventory.linesNeedReview", { invalid })}</strong>}
          {!rows.length && <strong>{t("location-inventory.addItemsInInventory")}</strong>}
          {!access.pending && !access.allowed && <span>{t("location-inventory.excelExportPermissionRequired")}</span>}
          <span role="status">{message}</span>
        </div>
        <div className="overflow-x-auto">
          <MobileCardsTable mobileLayout="scroll" className="w-full text-start [&_td]:p-2 [&_th]:p-2 [&_th]:text-start">
            <thead>
              <tr>
                {[t("location-inventory.itemCode"), t("location-inventory.itemName2"), t("location-inventory.qty")].map(
                  (h) => (
                    <th key={h}>{h}</th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <ReviewRow key={item.line.stockItemId} item={item} editor={editor} />
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </fieldset>
    </div>
  );
}

function ArticleCodeOptions({ products }: { products: UseQueryResult<Product[], Error> }) {
  return (
    <datalist id="mhd-articles">
      {products.data
        ?.filter((p) => p.active && p.articleCode)
        .map((p) => (
          <option key={p.articleCode} value={p.articleCode ?? ""}>
            {p.name}
          </option>
        ))}
    </datalist>
  );
}
