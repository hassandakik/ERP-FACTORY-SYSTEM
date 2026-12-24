import type { OffloadContainer, OffloadFormFields } from "./offloadDialogTypes";
import { useEffect } from "react";
import { factoryApiRequest } from "@/lib/factoryApi";
import { erpEndpoints } from "@/lib/api/erpEndpoints";

/** The container's own rate for a charge in the container's currency; "1" on a foreign container means none was recorded. */
export function containerChargeRate(currency: string, containerCurrency: string, containerRate: string): string {
  if (currency.toUpperCase() !== containerCurrency.toUpperCase()) return "";
  const rate = Number(containerRate);
  return rate > 0 && rate !== 1 ? containerRate : "";
}

/** The USD value of one unit of a currency on `date` (today without one), or `fallback` when it cannot be loaded. */
export async function loadChargeRate(currency: string, fallback: string, date?: string): Promise<string> {
  try {
    const response = await factoryApiRequest(
      "GET",
      date ? erpEndpoints.fxRateOnDate(currency, date) : erpEndpoints.fxRateLatest(currency)
    );
    const data = response.ok ? await response.json() : null;
    return Number(data?.rate) > 0 ? String(data.rate) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Keeps an offload charge's exchange rate in step with its currency. A rate that cannot be
 * loaded is left empty for the user to type: it is never taken as 1, nor from another currency.
 */
export function useChargeRate({
  currency,
  containerCurrency,
  containerRate,
  fromContainer,
  setRate,
  setLoading,
  setManual,
}: {
  currency: string;
  containerCurrency: string;
  containerRate: string;
  fromContainer: boolean;
  setRate: (rate: string) => void;
  setLoading: (loading: boolean) => void;
  setManual: (manual: boolean) => void;
}) {
  useEffect(() => {
    const containerOwn = containerChargeRate(currency, containerCurrency, containerRate);
    setManual(false);
    setLoading(false);
    if (currency === "USD") {
      setRate("1");
      return;
    }
    if (fromContainer && containerOwn) {
      setRate(containerOwn);
      return;
    }
    let current = true;
    setRate("");
    setLoading(true);
    void loadChargeRate(currency, containerOwn).then((rate) => {
      if (!current) return;
      setRate(rate);
      setManual(!rate);
      setLoading(false);
    });
    return () => {
      current = false;
    };
  }, [currency, containerCurrency, containerRate, fromContainer, setRate, setLoading, setManual]);
}

/** The container's own USD rate, or "" when it was saved without one. */
export function ownMaterialRate(container: OffloadContainer): string {
  const currency = container.currencyCode || "USD";
  return currency === "USD" ? "1" : containerChargeRate(currency, currency, container.fxRateToUsd || "");
}

/** A container saved without a rate of its own is priced at the rate of the offload date. */
export function useRateOfOffloadDate(
  container: OffloadContainer | null | undefined,
  { currencyCode, offloadDate }: Pick<OffloadFormFields, "currencyCode" | "offloadDate">,
  setRate: (rate: string) => void
) {
  const containerId = container && !ownMaterialRate(container) ? container.id : null;
  useEffect(() => {
    if (containerId === null || !offloadDate) return;
    let current = true;
    setRate("");
    void loadChargeRate(currencyCode, "", offloadDate).then((rate) => {
      if (current) setRate(rate);
    });
    return () => {
      current = false;
    };
  }, [containerId, currencyCode, offloadDate, setRate]);
}
