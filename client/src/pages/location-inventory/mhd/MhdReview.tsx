import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { navigateQuantity } from "./quantityNavigation";
import { useContext, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useCan } from "@/hooks/useCan";
import { Button } from "@/components/ui/button";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { MhdSales } from "./MhdSales";
import { changeLine, destination, proformaBook, review, suggestion, type Price, type Product } from "./mhdOrder";
import { setQuantity } from "./mhdDraftStorage";
import type { useMhdDraft } from "./useMhdDraft";

type Editor = ReturnType<typeof useMhdDraft>;
type Customer = { id: number; legalName: string; companyId: number };
const field = "h-8 rounded border bg-background px-2";
function useFactoryList<T>(scope: string, path: string, enabled = true) {
  return useQuery<T[]>({
    queryKey: erpCompanyDataKey("/api/factory/" + path, scope, "mhd-review"),
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
}
function useReviewData(scope: string, editor: Editor) {
  const { draft } = editor;
  const products = useFactoryList<Product>(scope, "bale-products?profile=picker");
  const customers = useFactoryList<Customer>(scope, "customers");
  const id = products.data?.[0]?.companyId;
  const options = (customers.data ?? []).filter((c) => c.companyId === id);
  const customer = options.find((c) => c.id === draft.customer);
  const base = "customer-price-lists/" + customer?.id;
  const destinations = useFactoryList<string>(scope, base + "/destinations", !!customer);
  const chosen = destinations.data?.includes(draft.destination ?? "") && !!customer;
  const prices = useFactoryList<Price>(
    scope,
    base + "?destination=" + encodeURIComponent(draft.destination ?? ""),
    !!chosen
  );
  const view = useContext(MhdSales);
  const codes = view?.data?.sourceCodes;
  const rows = useMemo(
    () => review(draft, products.data ?? [], chosen ? (prices.data ?? []) : [], codes ?? {}),
    [draft, products.data, prices.data, chosen, codes]
  );
  const factory = useCompany().companies.find((c) => c.id === id);
  return { products, customers, options, destinations, prices, rows, view, factory, chosen };
}
function Pricing({ editor, data }: { editor: Editor; data: ReturnType<typeof useReviewData> }) {
  const { draft, edit } = editor;
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <strong>{data.factory?.name ?? "Factory"} · USD</strong>
      <select
        aria-label="Factory customer"
        className={field + " max-w-56"}
        value={draft.customer ?? ""}
        onChange={(e) => edit(destination(draft, Number(e.target.value) || undefined))}
      >
        <option value="">Manual prices</option>
        {data.options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.legalName}
          </option>
        ))}
      </select>
      {draft.customer && (
        <select
          aria-label="Price destination"
          className={field}
          value={draft.destination ?? ""}
          onChange={(e) => edit(destination(draft, draft.customer, e.target.value))}
        >
          <option value="">Choose destination</option>
          {data.destinations.data?.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      )}
      {data.products.isError && (
        <Button size="sm" onClick={() => void data.products.refetch()}>
          Factory catalog unavailable · Retry
        </Button>
      )}
      {data.customers.isError && <span>Customer list unavailable · Manual prices only</span>}
      {(data.prices.isError || data.destinations.isError) && (
        <span>Agreed prices unavailable · Switch to manual prices</span>
      )}
      <span className="text-muted-foreground">Changing customer or destination resets price overrides.</span>
    </div>
  );
}
function ReviewRow({
  item,
  editor,
  target,
}: {
  item: ReturnType<typeof review>[number];
  editor: Editor;
  target: number;
}) {
  const { draft, edit } = editor;
  const { line, product, article, price, issue } = item;
  const view = useContext(MhdSales);
  const suggested = view ? suggestion(view, line.stockItemId, target) : null;
  const patch = (fields: Partial<typeof line>) => edit(changeLine(draft, line, fields));
  return (
    <tr className="border-t">
      <td>
        {line.stockItemCode} · {line.stockItemName}
      </td>
      <td>
        <input
          aria-label={"Article " + line.stockItemCode}
          list="mhd-articles"
          className={field + " w-32"}
          value={line.article ?? article}
          onChange={(e) => patch({ article: e.target.value, price: undefined })}
        />
        <div>{product?.name}</div>
      </td>
      <td>{suggested?.stock ?? "—"}</td>
      <td>{suggested?.incoming ?? "—"}</td>
      <td>
        {suggested?.qty ? (
          <Button size="sm" variant="outline" onClick={() => edit(setQuantity(draft, line, suggested.qty))}>
            Apply {suggested.qty}
          </Button>
        ) : (
          (suggested?.qty ?? "—")
        )}
      </td>
      <td>
        <input
          aria-label={"Quantity " + line.stockItemCode}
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
      </td>
      <td>{product?.weightPerBaleKg ? Number(product.weightPerBaleKg) * line.qty : "—"}</td>
      <td>
        <input
          aria-label={"Price " + line.stockItemCode}
          inputMode="decimal"
          className={field + " w-24"}
          onFocus={(e) => e.currentTarget.select()}
          value={line.price ?? price ?? ""}
          onChange={(e) => {
            if (/^\d{0,9}(\.\d{0,2})?$/.test(e.target.value))
              patch({ price: e.target.value, article: article || line.article });
          }}
        />
        {line.price !== undefined ? (
          <button className="block underline" onClick={() => patch({ price: undefined })}>
            Reset
          </button>
        ) : price ? (
          " Agreed"
        ) : null}
      </td>
      <td className="text-amber-700">{issue}</td>
      <td>
        <button className="underline" onClick={() => edit(setQuantity(draft, line, 0))}>
          Remove
        </button>
      </td>
    </tr>
  );
}

export function MhdReview({ editor, scope, target }: { editor: Editor; scope: string; target: number }) {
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
    rows.every((r) => !!data.view?.data?.sourceCodes?.[r.line.stockItemId]) &&
    (!draft.customer || (data.chosen && data.prices.isSuccess && !data.prices.isFetching));
  async function download() {
    if (!ready || busy) return;
    setBusy(true);
    setMessage("");
    const snapshot = captureCompanyReadSnapshot();
    try {
      if (!(await editor.save())) throw Error("Save failed");
      const { writeFile } = await import("@/lib/excelHelper");
      const book = await proformaBook(rows);
      await writeFile(book, (draft.name.trim() || "Proforma").replace(/[^\w -]/g, "_") + ".xlsx", snapshot);
      setMessage("Excel exported");
    } catch {
      setMessage("Could not save and export. Check the draft and retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex-1 min-h-0 overflow-auto p-3 text-xs">
      <fieldset className="min-w-0" disabled={busy}>
        {rows.some((r) => !data.view?.data?.sourceCodes?.[r.line.stockItemId]) && (
          <p role="status">Select companies and verify access to every ERP item before exporting.</p>
        )}
        <Pricing data={data} editor={editor} />
        <p className="my-2">
          Suggestions use daily net sales × {target} days of coverage, less current and incoming stock. A dash means
          incomplete data or access.
        </p>
        <datalist id="mhd-articles">
          {products.data
            ?.filter((p) => p.active && p.articleCode)
            .map((p) => (
              <option key={p.articleCode} value={p.articleCode ?? ""}>
                {p.name}
              </option>
            ))}
        </datalist>
        <div className="flex flex-wrap items-center gap-3 mb-2">
          <Button size="sm" disabled={!ready || busy} onClick={() => void download()}>
            Export Excel
          </Button>
          <strong>
            {invalid
              ? invalid + " lines need review"
              : rows.length
                ? "USD " + rows.reduce((s, r) => s + r.line.qty * (r.price ?? 0), 0).toFixed(2)
                : "Add items in inventory"}
          </strong>
          {!access.pending && !access.allowed && <span>Excel export permission required</span>}
          <span role="status">{message}</span>
        </div>
        <div className="overflow-x-auto">
          <MobileCardsTable mobileLayout="scroll" className="w-full text-start [&_td]:p-2 [&_th]:p-2 [&_th]:text-start">
            <thead>
              <tr>
                {[
                  "ERP item",
                  "Factory article",
                  "Stock",
                  "OTW",
                  "Suggested",
                  "Qty",
                  "KG",
                  "USD / bale",
                  "Check",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <ReviewRow key={item.line.stockItemId} item={item} editor={editor} target={target} />
              ))}
            </tbody>
          </MobileCardsTable>
        </div>
      </fieldset>
    </div>
  );
}
