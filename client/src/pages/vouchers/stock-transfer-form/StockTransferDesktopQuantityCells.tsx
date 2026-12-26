import { focusScopedTestId } from "@/lib/scopedFocus";
import { typedTransferQuantity } from "./typedTransferQuantity";
import type { StockTransferFormModel } from "./useStockTransferFormModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

const focusInput = (id: string, delay = 50, anchor?: Element | null) =>
  focusScopedTestId(id, { select: true, delay, anchor });

export function StockTransferDesktopQuantityCells({ model, index }: { model: StockTransferFormModel; index: number }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const m = model;
  const entry = m.lines.transferEntries[index];
  const appendAndFocus = (anchor?: Element | null) => {
    m.lines.appendTransfer({
      sourceLocationId: 0,
      sourceLocationName: "",
      stockItemId: 0,
      stockItemCode: "",
      stockItemName: "",
      quantity: "",
      rate: "",
    });
    focusInput(m.isPOS ? `input-item-name-${index + 1}` : `input-source-${index + 1}`, 100, anchor);
  };
  const moveRow = (event: React.KeyboardEvent<HTMLInputElement>, column: "rate" | "quantity") => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return false;
    event.preventDefault();
    const next = index + (event.key === "ArrowUp" ? -1 : 1);
    if (next >= 0 && next < m.lines.transferFields.length) {
      focusInput(`input-transfer-${column}-${next}`, 50, event.currentTarget);
    }
    return true;
  };
  return (
    <>
      <div className="w-16 sm:w-24 border-e h-9 sm:h-10">
        <input
          type="text"
          inputMode="decimal"
          value={
            m.lookup.transferQtyDraft[index] !== undefined ? m.lookup.transferQtyDraft[index] : entry?.quantity || ""
          }
          onFocus={() => m.lookup.setTransferQtyDraft((draft) => ({ ...draft, [index]: entry?.quantity || "" }))}
          onChange={(event) => {
            const raw = event.target.value;
            m.lookup.setTransferQtyDraft((draft) => ({ ...draft, [index]: raw }));
            if (!raw.startsWith("+") && !raw.startsWith("-"))
              m.lines.stockTransferForm.setValue(`entries.${index}.quantity`, raw);
          }}
          onBlur={(event) => {
            const raw = (m.lookup.transferQtyDraft[index] ?? event.target.value).trim();
            m.lookup.setTransferQtyDraft((draft) => {
              const next = { ...draft };
              delete next[index];
              return next;
            });
            const quantity = typedTransferQuantity(
              raw,
              m.lines.stockTransferForm.getValues(`entries.${index}`),
              m.voucherIdToEdit ? m.stockTransferToEdit?.items : undefined
            );
            if (quantity !== null) m.lines.stockTransferForm.setValue(`entries.${index}.quantity`, quantity);
          }}
          onKeyDown={(event) => {
            const anchor = event.currentTarget;
            if (moveRow(event, "quantity")) return;
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              focusInput(`input-item-name-${index}`, 50, anchor);
            } else if (event.key === "ArrowRight" && !m.isPOS) {
              event.preventDefault();
              focusInput(`input-transfer-rate-${index}`, 50, anchor);
              return;
            }

            navigateQuantityCell();

            function navigateQuantityCell() {
              if (event.key === "Tab" && !event.shiftKey) {
                event.preventDefault();
                if (!m.isPOS) focusInput(`input-transfer-rate-${index}`, 50, anchor);
                else if (index < m.lines.transferFields.length - 1)
                  focusInput(`input-item-name-${index + 1}`, 50, anchor);
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (index === m.lines.transferFields.length - 1) appendAndFocus(anchor);
              }
            }
          }}
          placeholder={m.voucherIdToEdit ? t("vouchers.t1ToReduce2") : "0"}
          className="w-full h-full px-3 bg-transparent outline-hidden focus:bg-accent/20 font-mono text-end"
          data-testid={`input-transfer-quantity-${index}`}
        />
      </div>
      {!m.isPOS && (
        <>
          <div className="w-16 sm:w-24 border-e h-9 sm:h-10">
            <input
              type="number"
              step="0.01"
              value={entry?.rate || ""}
              onChange={(event) => m.lines.stockTransferForm.setValue(`entries.${index}.rate`, event.target.value)}
              onKeyDown={(event) => {
                const anchor = event.currentTarget;
                if (moveRow(event, "rate")) return;
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  focusInput(`input-transfer-quantity-${index}`, 50, anchor);
                } else if (event.key === "Tab" && !event.shiftKey) {
                  event.preventDefault();
                  if (index < m.lines.transferFields.length - 1) focusInput(`input-item-name-${index + 1}`, 50, anchor);
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (index === m.lines.transferFields.length - 1) appendAndFocus(anchor);
                }
              }}
              placeholder="0"
              className="w-full h-full px-3 bg-transparent outline-hidden focus:bg-accent/20 font-mono text-end"
              data-testid={`input-transfer-rate-${index}`}
            />
          </div>
          <div className="w-20 sm:w-28 border-e h-9 sm:h-10 bg-muted/30 flex items-center justify-end px-2 sm:px-3 font-mono text-xs sm:text-sm">
            {m.formatAmount(parseFloat(entry?.quantity || "0") * parseFloat(entry?.rate || "0"))}
          </div>
        </>
      )}
    </>
  );
}
