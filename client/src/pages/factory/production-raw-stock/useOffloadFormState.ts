/**
 * Form state and container prefill for the production raw-stock OffloadDialog.
 *
 * Extracted from OffloadDialog.tsx during the P1 god-file split. Owns the
 * user-editable fields, the lazy idempotency key, the live USD exchange-rate
 * auto-fetch effects (freight / other charges / commission currencies), the
 * additional-charges row handlers, and the big container-selection prefill
 * (including the PARTIALLY_RECEIVED lock-down path).
 */

import { useEffect } from "react";
import { factoryApiRequest } from "@/lib/factoryApi";
import { containerChargeRate, loadChargeRate, useChargeRate } from "./useChargeRate";
import type { OffloadContainer, OffloadSupplierOption } from "./offloadDialogTypes";
import { useOffloadFormFields } from "./useOffloadFormFields";

export function useOffloadFormState(
  open: boolean,
  availableContainers: OffloadContainer[],
  factorySuppliers: OffloadSupplierOption[]
) {
  const offloadFormFields = useOffloadFormFields(open, availableContainers);
  const {
    idempotencyKeyRef,
    setOffloadDate,
    setSelectedContainerId,
    setActualReceivedKg,
    setCostPerKg,
    currencyCode,
    setCurrencyCode,
    fxRateToUsd,
    setFxRateToUsd,
    setFreight,
    setFreightAccountId,
    freightCurrencyCode,
    setFreightCurrencyCode,
    setFreightFxRate,
    setFreightFxRateLoading,
    setFreightFxRateManual,
    freightFromContainer,
    setFreightFromContainer,
    setOtherCharges,
    setOtherChargesAccountId,
    otherChargesCurrencyCode,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setOtherChargesFxRateLoading,
    setOtherChargesFxRateManual,
    otherChargesFromContainer,
    setOtherChargesFromContainer,
    setCommissionFromContainer,
    containerCommissionCcy,
    setContainerCommissionCcy,
    setCommissionPersonName,
    setCommissionType,
    setCommissionRate,
    setCommissionFxRate,
    setCommissionFxRateLoading,
    setCommissionFxEffectiveDate,
    setDutyAmount,
    setDutyAccountId,
    setDutyPending,
    setAdditionalCharges,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
    selectedContainer,
    isSubsequentReceipt,
    partialReceiptInfo,
    receiptValue,
    fields,
    estimatedAvgCostKg,
  } = offloadFormFields;

  // A container saved without a rate of its own is priced at the rate of the offload date.
  const lacksOwnRate =
    !!selectedContainer &&
    currencyCode !== "USD" &&
    !containerChargeRate(currencyCode, currencyCode, selectedContainer.fxRateToUsd || "");
  useEffect(() => {
    if (!lacksOwnRate || !fields.offloadDate) return;
    let current = true;
    setFxRateToUsd("");
    void loadChargeRate(currencyCode, "", fields.offloadDate).then((rate) => {
      if (current) setFxRateToUsd(rate);
    });
    return () => {
      current = false;
    };
  }, [lacksOwnRate, selectedContainer?.id, currencyCode, fields.offloadDate, setFxRateToUsd]);

  useChargeRate({
    currency: freightCurrencyCode,
    containerCurrency: currencyCode,
    containerRate: fxRateToUsd,
    fromContainer: freightFromContainer,
    setRate: setFreightFxRate,
    setLoading: setFreightFxRateLoading,
    setManual: setFreightFxRateManual,
  });
  useChargeRate({
    currency: otherChargesCurrencyCode,
    containerCurrency: currencyCode,
    containerRate: fxRateToUsd,
    fromContainer: otherChargesFromContainer,
    setRate: setOtherChargesFxRate,
    setLoading: setOtherChargesFxRateLoading,
    setManual: setOtherChargesFxRateManual,
  });

  // Auto-fetch commission FX when commission currency differs from both USD and the
  // container currency.  A EUR commission on an AUD container must use EUR/USD (1.18),
  // not the container's AUD/USD rate (0.67).
  useEffect(() => {
    const commCcy = containerCommissionCcy.toUpperCase();
    const containerCcy = currencyCode.toUpperCase();
    if (commCcy === "USD") {
      setCommissionFxRate("1");
      setCommissionFxEffectiveDate(null);
      return;
    }
    if (commCcy === containerCcy) {
      // Same currency as container — reuse the already-resolved container FX
      setCommissionFxRate(fxRateToUsd);
      setCommissionFxEffectiveDate(null);
      return;
    }
    // Different non-USD currency — resolve independently
    setCommissionFxRateLoading(true);
    factoryApiRequest("GET", `/api/factory/fx-rates/latest/${commCcy}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.rate) {
          setCommissionFxRate(String(data.rate));
          setCommissionFxEffectiveDate(data.date ?? null);
        }
      })
      .catch(() => {
        // No latest rate available: the user enters the commission FX rate manually.
      })
      .finally(() => setCommissionFxRateLoading(false));
  }, [
    containerCommissionCcy,
    currencyCode,
    fxRateToUsd,
    setCommissionFxRate,
    setCommissionFxRateLoading,
    setCommissionFxEffectiveDate,
  ]);

  const handleContainerSelect = (id: string) => {
    setSelectedContainerId(id);
    const container = availableContainers.find((c) => c.id.toString() === id);
    if (!container) return;

    const ccy = container.currencyCode || "USD";
    setCurrencyCode(ccy);
    setFxRateToUsd(ccy === "USD" ? "1" : containerChargeRate(ccy, ccy, container.fxRateToUsd || ""));
    setCostPerKg(container.ratePerKg || "");
    // For PARTIALLY_RECEIVED containers the charges were posted at first offload.
    // Default the received-kg field to the remaining amount instead of the full declared weight.
    if (container.status === "PARTIALLY_RECEIVED") {
      const declared = parseFloat(container.totalKg || "0");
      const alreadyReceived = parseFloat(container.actualReceivedKg || "0");
      const remaining = Math.max(0, declared - alreadyReceived);
      setActualReceivedKg(String(remaining.toFixed(3)));
      // For continuation receipts, pre-fill the fixed landed rate from raw stock (informational —
      // the server uses the DB rate; the field is disabled so the user cannot override it).
      const resolveCostPerKgContainer = () => setCostPerKg(container.fixedCostPerKgUsd || container.ratePerKg || "");
      resolveCostPerKgContainer();
      // Clear charge fields — they are locked for subsequent receipts
      setFreight("");
      setFreightAccountId("");
      setFreightFromContainer(false);
      setOtherCharges("");
      setOtherChargesAccountId("");
      setOtherChargesFromContainer(false);
      setCommissionPersonName("");
      setCommissionRate("");
      setCommissionFromContainer(false);
      setDutyAmount("");
      setDutyAccountId("");
      setDutyPending(false);
      setAdditionalCharges([]);
      idempotencyKeyRef.current = null; // reset key on new container selection
      return;
    }

    setActualReceivedKg(container.totalKg || "");

    const freightVal = parseFloat(container.freight || "0");
    setFreight(freightVal > 0 ? String(freightVal) : "");
    setFreightFromContainer(freightVal > 0);
    const ocVal = otherChargesAmount(container, ccy, setFreightCurrencyCode, setFreightAccountId);
    setOtherCharges(ocVal > 0 ? String(ocVal) : "");
    setOtherChargesFromContainer(ocVal > 0);
    const commAmt = resolveCommissionAmount(container, ccy, setOtherChargesCurrencyCode, setOtherChargesAccountId);
    if (commAmt > 0) {
      setCommissionType("FIXED");
      setCommissionRate(String(commAmt));
      setCommissionFromContainer(true);
      const commCcy = (container.commissionCurrencyCode || ccy).toUpperCase();
      setContainerCommissionCcy(commCcy);
      const resolveBroker = () =>
        container.commissionSupplierId ? factorySuppliers.find((s) => s.id === container.commissionSupplierId) : null;
      const broker = resolveBroker();
      setCommissionPersonName(broker?.name || "Commission");
      setCommissionFxRate(initialCommissionFxRate(container, commCcy, ccy));
    }
  };
  return {
    idempotencyKeyRef,
    fields,
    selectedContainer,
    isSubsequentReceipt,
    partialReceiptInfo,
    receiptValue,
    estimatedAvgCostKg,
    // setters used by the dialog UI
    setOffloadDate,
    setActualReceivedKg,
    setCostPerKg,
    setFreight,
    setFreightAccountId,
    setOtherCharges,
    setOtherChargesAccountId,
    setFreightCurrencyCode,
    setFreightFxRate,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setDutyAmount,
    setDutyAccountId,
    setDutyPending,
    setAdditionalCharges,
    // container + charge row actions
    handleContainerSelect,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
  };
}

function initialCommissionFxRate(container: OffloadContainer, commCcy: string, ccy: string) {
  // Initialize commission FX: prefer the container's stored commission-specific rate,
  // then fall back to container material FX (valid only when same currency).
  const storedCommFx = parseFloat(container.commissionFxRateToUsd || "");
  const storedCommFxConfirmed = container.commissionFxRateConfirmed === true;
  if (commCcy === "USD") return "1";
  if (Number.isFinite(storedCommFx) && storedCommFx > 0 && storedCommFxConfirmed) return String(storedCommFx);
  return commCcy === ccy.toUpperCase() ? containerChargeRate(ccy, ccy, container.fxRateToUsd || "") : "";
}

function otherChargesAmount(
  container: OffloadContainer,
  ccy: string,
  setFreightCurrencyCode: React.Dispatch<React.SetStateAction<string>>,
  setFreightAccountId: React.Dispatch<React.SetStateAction<string>>
) {
  const effectiveFreightCcy = container.freightCurrencyCode || ccy;
  setFreightCurrencyCode(effectiveFreightCcy);
  // Priority: explicit freight supplier → own account → nothing.
  // DO NOT fall back to container.freightAccountId (that is the DR expense
  // account, not the credit destination) and do not auto-assign the material
  // supplier — the user must explicitly pick where freight goes.
  if (container.freightSupplierId) setFreightAccountId(`SUP:${container.freightSupplierId}`);
  else if (container.freightPaidBy === "own" && container.freightOwnAccountId)
    setFreightAccountId(String(container.freightOwnAccountId));
  else setFreightAccountId("");

  const ocVal = parseFloat(container.otherCharges || "0");
  return ocVal;
}

function resolveCommissionAmount(
  container: OffloadContainer,
  ccy: string,
  setOtherChargesCurrencyCode: React.Dispatch<React.SetStateAction<string>>,
  setOtherChargesAccountId: React.Dispatch<React.SetStateAction<string>>
) {
  const effectiveOcCcy = container.otherChargesCurrencyCode || ccy;
  setOtherChargesCurrencyCode(effectiveOcCcy);
  if (container.otherChargesSupplierId) setOtherChargesAccountId(`SUP:${container.otherChargesSupplierId}`);
  else if (container.otherChargesAccountId) setOtherChargesAccountId(String(container.otherChargesAccountId));

  const commAmt = parseFloat(container.commissionAmount || "0");
  return commAmt;
}
