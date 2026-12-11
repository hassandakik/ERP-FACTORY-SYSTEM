// The sale lines and note. Lines follow the display currency: a switch between
// USD and a local currency (or a new dated rate) re-prices every line.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Decimal from "decimal.js";
import type { Currency } from "@/contexts/CurrencyContext";
import type { SaleRow } from "../pos-components/posTypes";
import type { PosCart, PosSaleCurrency } from "./posSaleContracts";
import { posDisplayLineAmount } from "../utils/posCalculations";

export const emptyPosSaleRow = (): SaleRow => ({ id: "1", itemName: "", quantity: 0, rate: 0, rateUSD: 0, amount: 0 });

export function usePosCart(input: { currency: PosSaleCurrency; editVoucherId?: string; companyId?: number }): PosCart {
  const [rows, setRows] = useState<SaleRow[]>(() => [emptyPosSaleRow()]);
  const [notes, setNotes] = useState("");
  usePosRowsFollowCurrency({ ...input, setRows });
  const hasValidItems = useMemo(() => rows.some((row) => row.stockItemId && row.quantity > 0), [rows]);
  const reset = useCallback(() => {
    setRows([emptyPosSaleRow()]);
    setNotes("");
  }, []);
  return { rows, setRows, notes, setNotes, hasValidItems, reset };
}

// Keep a line's display price and canonical USD rate synchronized when
// switching USD/ZMW or selecting a different sale date. A date change while
// entering K preserves the typed K price and recalculates its USD equivalent.
// Do not reinterpret the rows until a valid dated FX rate has resolved.
function usePosRowsFollowCurrency({
  currency: { activeCurrency, exchangeRate, editingLocalSale, editingUsdSale },
  editVoucherId,
  companyId,
  setRows,
}: {
  currency: PosSaleCurrency;
  editVoucherId?: string;
  companyId?: number;
  setRows: PosCart["setRows"];
}) {
  const lastDisplayedFx = useRef<{ companyId: number; currency: Currency; rate: number | null } | null>(null);
  useEffect(() => {
    if ((editVoucherId && !editingLocalSale && !editingUsdSale) || !companyId) return;
    if (activeCurrency !== "USD" && (!exchangeRate || !Number.isFinite(exchangeRate))) return;
    const next = { companyId, currency: activeCurrency, rate: exchangeRate };
    const old = lastDisplayedFx.current;
    if (!old || old.companyId !== next.companyId) {
      lastDisplayedFx.current = next;
      return;
    }
    if (old.currency === next.currency && old.rate === next.rate) return;
    setRows((oldRows) =>
      oldRows.map((row) => {
        if (!row.stockItemId || !Number.isFinite(row.rateUSD)) return row;
        const newUsd =
          !editingUsdSale && old.currency === next.currency && next.currency !== "USD"
            ? row.rate / next.rate!
            : row.rateUSD;
        const displayRate =
          next.currency === "USD"
            ? editVoucherId && !editingUsdSale
              ? new Decimal(newUsd).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
              : newUsd
            : new Decimal(newUsd)
                .times(next.rate!)
                .toDecimalPlaces(
                  next.currency === "CFA" && (!editVoucherId || editingUsdSale) ? 0 : 2,
                  Decimal.ROUND_HALF_UP
                )
                .toNumber();
        return {
          ...row,
          rateUSD: newUsd,
          rate: displayRate,
          amount:
            next.currency === "ZMW"
              ? posDisplayLineAmount(next.currency, row.quantity, displayRate)
              : new Decimal(row.quantity).times(displayRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        };
      })
    );
    lastDisplayedFx.current = next;
  }, [activeCurrency, exchangeRate, editVoucherId, editingLocalSale, editingUsdSale, companyId, setRows]);
}
