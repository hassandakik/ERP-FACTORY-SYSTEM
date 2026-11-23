// Extracted from ./useContainerFormDialogState.ts
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useAdminOverride } from "@/hooks/use-admin-override";
import {
  BLANK_FORM,
  normalizeText,
  stripTrailingZeros,
  type ContainerFormDialogProps,
  type FormData,
  type OtherChargeLine,
} from "./ContainerFormDialogEnsureDatedAutoFxRate";

export function useContainerFormDialogStatePart1(editingContainer: ContainerFormDialogProps["editingContainer"]) {
  const { toast } = useToast();
  const { wrapAdminAction, AdminDialog } = useAdminOverride();
  const [formData, setFormData] = useState<FormData>(BLANK_FORM);
  const [currency, setCurrency] = useState("USD");
  const [fxRate, setFxRate] = useState("1");
  const [fxRateSource, setFxRateSource] = useState<"auto" | "manual">("auto");
  const [fxEffectiveDate, setFxEffectiveDate] = useState("");
  const [fxIsSuggestion, setFxIsSuggestion] = useState(false);
  // Hydrating an edit happens after the first render. The FX effect must not
  // apply the previous (usually USD/auto) state over that stored manual rate.
  const skipFxEffectForEditId = useRef<number | null>(null);
  const [otherChargeLines, setOtherChargeLines] = useState<OtherChargeLine[]>([]);

  const resetForm = () => {
    setFormData(BLANK_FORM);
    setOtherChargeLines([]);
    setCurrency("USD");
    setFxRate("1");
    setFxRateSource("auto");
    setFxEffectiveDate("");
    setFxIsSuggestion(false);
  };

  useEffect(() => {
    if (!editingContainer) {
      skipFxEffectForEditId.current = null;
      resetForm();
      return;
    }
    skipFxEffectForEditId.current = editingContainer.id;
    const c = editingContainer as unknown as { containerNumber: string | null | undefined } & {
      supplierId: { toString: (...args: unknown[]) => string };
    } & { origin: string | null | undefined } & { totalKg: string | number | null | undefined } & {
      ratePerKg: string | number | null | undefined;
    } & { arrivalDate: string | null | undefined } & { notes: string | null | undefined } & { status: string } & {
      commissionAmount: string | number | null | undefined;
    } & { commissionCurrencyCode: string } & { commissionAccountId: unknown } & {
      commissionAccountId: Parameters<typeof String>[0];
    } & { commissionSupplierId: unknown } & { commissionSupplierId: Parameters<typeof String>[0] } & {
      commissionNotes: string | null | undefined;
    } & { freight: string | number | null | undefined } & { freightCurrencyCode: string } & {
      freightAccountId: unknown;
    } & { freightAccountId: Parameters<typeof String>[0] } & { freightPaidBy: "supplier" | "own" } & {
      freightOwnAccountId: unknown;
    } & { freightOwnAccountId: Parameters<typeof String>[0] } & {
      freightSupplierId: number | string | null | undefined;
    } & { otherCharges: string | number | null | undefined } & {
      otherChargesAccountId: unknown;
    } & { otherChargesAccountId: Parameters<typeof String>[0] } & { currencyCode: React.SetStateAction<string> } & {
      fxRateToUsd: string | number | null | undefined;
    } & { fxRateSource: React.SetStateAction<"auto" | "manual"> } & { fxRateDateImport: React.SetStateAction<string> };
    setFormData({
      containerNumber: normalizeText(c.containerNumber),
      supplierId: c.supplierId?.toString() || "",
      origin: normalizeText(c.origin),
      totalKg: stripTrailingZeros(c.totalKg),
      ratePerKg: stripTrailingZeros(c.ratePerKg),
      arrivalDate: normalizeText(c.arrivalDate),
      notes: normalizeText(c.notes),
      status: c.status,
      commissionAmount: stripTrailingZeros(c.commissionAmount),
      commissionCurrencyCode: c.commissionCurrencyCode || "USD",
      commissionAccountId: c.commissionAccountId ? String(c.commissionAccountId) : "",
      commissionSupplierId: c.commissionSupplierId ? String(c.commissionSupplierId) : "",
      commissionNotes: normalizeText(c.commissionNotes),
      freight: stripTrailingZeros(c.freight),
      freightCurrencyCode: c.freightCurrencyCode || "USD",
      freightAccountId: c.freightAccountId ? String(c.freightAccountId) : "",
      freightPaidBy: (c.freightPaidBy as "supplier" | "own") || "supplier",
      freightSupplierId: c.freightSupplierId ? String(c.freightSupplierId) : "",
      freightOwnAccountId: c.freightOwnAccountId ? String(c.freightOwnAccountId) : "",
      otherCharges: stripTrailingZeros(c.otherCharges),
      otherChargesAccountId: c.otherChargesAccountId ? String(c.otherChargesAccountId) : "",
    });
    setCurrency(c.currencyCode || "USD");
    setFxRate(stripTrailingZeros(c.fxRateToUsd) || "1");
    setFxRateSource(c.fxRateSource || "auto");
    setFxEffectiveDate(c.fxRateDateImport || "");
    setFxIsSuggestion(false);
  }, [editingContainer]);

  useEffect(() => {
    if (!editingContainer) {
      setOtherChargeLines([]);
      return;
    }
    const containerCcy = (editingContainer as { currencyCode?: string | null }).currencyCode || "USD";
    factoryApiRequest("GET", `/api/factory/containers/${editingContainer.id}/other-charges`)
      .then((res) => (res.ok ? res.json() : []))
      .then(
        (
          charges: {
            amount?: string | null;
            currencyCode?: string | null;
            ledgerAccountId?: number | null;
            description?: string | null;
          }[]
        ) => {
          setOtherChargeLines(
            charges.map((c) => ({
              amount: stripTrailingZeros(c.amount),
              currencyCode: c.currencyCode || containerCcy,
              ledgerAccountId: c.ledgerAccountId ? String(c.ledgerAccountId) : "",
              narration: c.description || "",
            }))
          );
        }
      )
      .catch(() => setOtherChargeLines([]));
  }, [editingContainer]);

  useEffect(() => {
    // On the render where editingContainer changes, currency and fxRateSource
    // still belong to the previous form. The initialization effect above has
    // just loaded the persisted FX fields; do not overwrite them with USD=1
    // (or fetch an unrelated auto quote) using those stale render values.
    if (editingContainer && skipFxEffectForEditId.current === editingContainer.id) {
      skipFxEffectForEditId.current = null;
      return;
    }
    if (currency === "USD") {
      setFxRate("1");
      setFxEffectiveDate("");
      setFxIsSuggestion(false);
      return;
    }
    if (fxRateSource === "manual") return;
    // The "latest" rate is not the historical import rate. When editing an
    // unchanged currency/source, preserve the container's stored rate instead
    // of silently overwriting the form with today's FX quote.
    if (
      editingContainer &&
      currency === (editingContainer.currencyCode || "USD") &&
      fxRateSource === (editingContainer.fxRateSource || "auto") &&
      formData.arrivalDate === (editingContainer.arrivalDate || "")
    ) {
      // Restore the actual stored rate on returning to the original FX mode.
      // Otherwise a quote fetched for another currency could remain in state
      // and later be submitted as a manual historical exchange rate.
      setFxRate(stripTrailingZeros(editingContainer.fxRateToUsd) || "1");
      setFxEffectiveDate(editingContainer.fxRateDateImport || "");
      setFxIsSuggestion(false);
      return;
    }
    // Auto must preview the rate for the container's accounting date, not
    // today's quote when the arrival date is in the past.
    const arrivalDate = formData.arrivalDate.trim();
    const lookupPath = arrivalDate
      ? `/api/factory/fx-rates/${currency}/${arrivalDate}`
      : `/api/factory/fx-rates/latest/${currency}`;
    let cancelled = false;
    factoryApiRequest("GET", lookupPath)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        setFxRate(data?.rate ? String(data.rate) : "");
        setFxEffectiveDate(data?.effectiveDate || "");
        setFxIsSuggestion(!!data?.rate && data.saved === false);
      })
      .catch(() => {
        if (cancelled) return;
        setFxRate("");
        setFxEffectiveDate("");
        setFxIsSuggestion(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currency, fxRateSource, editingContainer, formData.arrivalDate]);
  return {
    toast,
    wrapAdminAction,
    AdminDialog,
    formData,
    setFormData,
    currency,
    setCurrency,
    fxRate,
    setFxRate,
    fxRateSource,
    setFxRateSource,
    fxEffectiveDate,
    fxIsSuggestion,
    otherChargeLines,
    setOtherChargeLines,
    resetForm,
  };
}
