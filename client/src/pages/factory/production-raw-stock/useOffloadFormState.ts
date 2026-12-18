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
    freightFromContainer,
    setFreightFromContainer,
    setOtherCharges,
    setOtherChargesAccountId,
    otherChargesCurrencyCode,
    setOtherChargesCurrencyCode,
    setOtherChargesFxRate,
    setOtherChargesFxRateLoading,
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

  // Auto-fetch the live USD exchange rate whenever the freight currency is changed
  // away from USD (and isn't already pinned to the container's own fx rate). Without
  // this, entering e.g. a EUR freight amount with fxRate left at "1" would post it to
  // the ledger as if it were already USD, silently overstating (or understating) the
  // landed cost — mirrors the same auto-fetch on FactoryContainerCreate.tsx.
  useEffect(() => {
    if (freightFromContainer) return;
    if (freightCurrencyCode === "USD") {
      setFreightFxRate("1");
      return;
    }
    setFreightFxRateLoading(true);
    factoryApiRequest("GET", `/api/factory/fx-rates/latest/${freightCurrencyCode}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.rate) setFreightFxRate(String(data.rate));
      })
      .catch(() => {
        // No latest rate available: the user enters the freight FX rate manually.
      })
      .finally(() => setFreightFxRateLoading(false));
  }, [freightCurrencyCode, freightFromContainer, setFreightFxRate, setFreightFxRateLoading]);

  // Same auto-fetch for Other Charges currency.
  useEffect(() => {
    if (otherChargesFromContainer) return;
    if (otherChargesCurrencyCode === "USD") {
      setOtherChargesFxRate("1");
      return;
    }
    setOtherChargesFxRateLoading(true);
    factoryApiRequest("GET", `/api/factory/fx-rates/latest/${otherChargesCurrencyCode}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.rate) setOtherChargesFxRate(String(data.rate));
      })
      .catch(() => {
        // No latest rate available: the user enters the other-charges FX rate manually.
      })
      .finally(() => setOtherChargesFxRateLoading(false));
  }, [otherChargesCurrencyCode, otherChargesFromContainer, setOtherChargesFxRate, setOtherChargesFxRateLoading]);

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
      setCommissionFxRate(fxRateToUsd || "1");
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
    setFxRateToUsd(container.fxRateToUsd || "1");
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
    const ocVal = otherChargesAmount(container, ccy, setFreightCurrencyCode, setFreightFxRate, setFreightAccountId);
    setOtherCharges(ocVal > 0 ? String(ocVal) : "");
    setOtherChargesFromContainer(ocVal > 0);
    const commAmt = resolveCommissionAmount(
      container,
      ccy,
      setOtherChargesCurrencyCode,
      setOtherChargesFxRate,
      setOtherChargesAccountId
    );
    if (commAmt > 0) {
      setCommissionType("FIXED");
      setCommissionRate(String(commAmt));
      setCommissionFromContainer(true);
      const commCcy = (container.commissionCurrencyCode || ccy).toUpperCase();
      setContainerCommissionCcy(commCcy);
      const resolveBroker = () => container.commissionSupplierId
        ? factorySuppliers.find((s) => s.id === container.commissionSupplierId)
        : null;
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
    setOtherChargesCurrencyCode,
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
  return commCcy === ccy.toUpperCase() ? container.fxRateToUsd || "1" : "";
}

function otherChargesAmount(
  container: OffloadContainer,
  ccy: string,
  setFreightCurrencyCode: React.Dispatch<React.SetStateAction<string>>,
  setFreightFxRate: React.Dispatch<React.SetStateAction<string>>,
  setFreightAccountId: React.Dispatch<React.SetStateAction<string>>
) {
  const effectiveFreightCcy = container.freightCurrencyCode || ccy;
  setFreightCurrencyCode(effectiveFreightCcy);
  setFreightFxRate(effectiveFreightCcy === "USD" ? "1" : container.fxRateToUsd || "1");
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
  setOtherChargesFxRate: React.Dispatch<React.SetStateAction<string>>,
  setOtherChargesAccountId: React.Dispatch<React.SetStateAction<string>>
) {
  const effectiveOcCcy = container.otherChargesCurrencyCode || ccy;
  setOtherChargesCurrencyCode(effectiveOcCcy);
  setOtherChargesFxRate(effectiveOcCcy === "USD" ? "1" : container.fxRateToUsd || "1");
  if (container.otherChargesSupplierId) setOtherChargesAccountId(`SUP:${container.otherChargesSupplierId}`);
  else if (container.otherChargesAccountId) setOtherChargesAccountId(String(container.otherChargesAccountId));

  const commAmt = parseFloat(container.commissionAmount || "0");
  return commAmt;
}
