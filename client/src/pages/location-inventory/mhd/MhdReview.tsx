import { DataTable } from "@/components/ui/data-table";
import { API } from "@/lib/api/endpoints";
import { navigateQuantity } from "./quantityNavigation";
import { useContext, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCan } from "@/hooks/useCan";
import { Button } from "@/components/ui/button";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { MhdSales } from "./MhdSales";
import { changeLine, proformaBook, review, type Product } from "./mhdOrder";
import { setQuantity } from "./mhdDraftStorage";
import type { useMhdDraft } from "./useMhdDraft";

type Editor = ReturnType<typeof useMhdDraft>;
const field = "h-8 rounded border bg-background px-2";
function useReviewData(scope: string, editor: Editor) {
  const { draft } = editor;
  const products = useQuery<Product[]>({
    queryKey: erpCompanyDataKey(API.factory.baleProducts.path + "?profile=picker", scope, "mhd-review"),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  const view = useContext(MhdSales);
  const codes = view?.data?.sourceCodes;
  const rows = useMemo(() => review(draft, products.data ?? [], codes ?? {}), [draft, products.data, codes]);
  return { products, rows, view };
}
function ReviewInput({
  item,
  editor,
  quantity,
}: {
  quantity?: boolean;
  item: ReturnType<typeof review>[number];
  editor: Editor;
}) {
  const { draft, edit } = editor;
  const { line, article, issue } = item;
  const patch = (fields: Partial<typeof line>) => edit(changeLine(draft, line, fields));
  return !quantity ? (
    <>
      <input
        aria-label={"Item code " + line.stockItemCode}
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
    </>
  ) : (
    <>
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
      <button className="ms-3 underline" onClick={() => edit(setQuantity(draft, line, 0))}>
        Remove
      </button>
    </>
  );
}

export function MhdReview({ editor, scope }: { editor: Editor; scope: string }) {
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
        {products.isError && (
          <Button size="sm" onClick={() => void products.refetch()}>
            Factory catalog unavailable · Retry
          </Button>
        )}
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
          {!!invalid && <strong>{invalid} lines need review</strong>}
          {!rows.length && <strong>Add items in inventory</strong>}
          {!access.pending && !access.allowed && <span>Excel export permission required</span>}
          <span role="status">{message}</span>
        </div>
        <div className="overflow-x-auto">
          <DataTable
            rows={rows}
            rowKey={(item) => item.line.stockItemId}
            virtualize={false}
            mobileLayout="scroll"
            density="compact"
            columns={[
              { id: "code", header: "Item code", cell: (item) => <ReviewInput item={item} editor={editor} /> },
              { id: "name", header: "Item name", cell: (item) => item.product?.name ?? item.line.stockItemName },
              { id: "qty", header: "Qty", cell: (item) => <ReviewInput quantity item={item} editor={editor} /> },
            ]}
          />
        </div>
      </fieldset>
    </div>
  );
}
