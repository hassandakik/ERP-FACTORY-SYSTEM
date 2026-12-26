// Extracted from ./useCreateProformaV5Model.ts
import type React from "react";
import { useEffect } from "react";
import type { Props } from "./types";
import { useCreateProformaV5DataModel } from "./useCreateProformaV5DataModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function useCreateProformaV5Handlers(
  open: Props["open"],
  onClose: Props["onClose"],
  articleRows: Props["articleRows"],
  onSuccess: Props["onSuccess"]
) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const hs = useCreateProformaV5DataModel({ open, onClose, articleRows, onSuccess });

  const {
    triggerAutosave,
    customerId,
    proformaName,
    destination,
    isActive,
    quantities,
    sellingPrices,
    sendToLoading,
    containerCount,
    containerNames,
  } = hs;
  useEffect(() => {
    triggerAutosave({
      customerId: customerId,
      proformaName: proformaName,
      destination: destination,
      isActive: isActive,
      quantities: quantities,
      sellingPrices: sellingPrices,
      sendToLoading: sendToLoading,
      containerCount: containerCount,
      containerNames: containerNames,
      savedAt: Date.now(),
    });
  }, [
    customerId,
    proformaName,
    destination,
    isActive,
    quantities,
    sellingPrices,
    sendToLoading,
    containerCount,
    containerNames,
    triggerAutosave,
  ]);

  useEffect(() => {
    const handler = createHandler({ handleSubmit });
    if (open) window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  function handleQtyChange(code: string, val: string) {
    hs.setQuantities((prev) => ({ ...prev, [code]: val }));
    hs.setErrors((prev) => {
      const n = { ...prev };
      delete n[`qty_${code}`];
      return n;
    });
  }

  function handleQtyKeyDown(e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number) {
    if (e.key === "ArrowDown" || e.key === "Enter") {
      e.preventDefault();
      const next = hs.qtyRefs.current[rowIdx + 1];
      if (next) {
        next.focus();
        next.select();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = hs.qtyRefs.current[rowIdx - 1];
      if (prev) {
        prev.focus();
        prev.select();
      }
    } else if (e.key === "Escape") {
      e.currentTarget.blur();
    }
  }

  function applyCatalogSellingPrice() {
    const m = hs.productMap();
    const next: Record<string, string> = {};
    for (const row of articleRows) {
      const p = m.get(row.articleCode);
      if (p?.sellingPrice && parseFloat(p.sellingPrice) > 0) next[row.articleCode] = p.sellingPrice;
    }
    hs.setSellingPrices((prev) => ({ ...prev, ...next }));
  }

  function applyCatalogProductionPrice() {
    const m = hs.productMap();
    const next: Record<string, string> = {};
    for (const row of articleRows) {
      const p = m.get(row.articleCode);
      if (p?.productionPrice && parseFloat(p.productionPrice) > 0) next[row.articleCode] = p.productionPrice;
    }
    hs.setSellingPrices((prev) => ({ ...prev, ...next }));
  }

  function updateContainerName(idx: number, val: string) {
    hs.setContainerNames((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  }

  function addContainer() {
    hs.setContainerNames((prev) => [...prev, `Container ${prev.length + 1}`]);
    hs.setContainerCount((prev) => String(parseInt(prev || "1") + 1));
  }
  function removeContainer(idx: number) {
    hs.setContainerNames((prev) => prev.filter((_, i) => i !== idx));
    hs.setContainerCount((prev) => String(Math.max(1, parseInt(prev || "1") - 1)));
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!hs.customerId) errs.customerId = "Customer is required";
    if (!hs.proformaName.trim()) errs.proformaName = "Proforma name is required";
    if (!hs.destination.trim()) errs.destination = "Destination is required";
    const hasQty = articleRows.some((r) => {
      const v = hs.quantities[r.articleCode];
      return v && parseInt(v) > 0;
    });
    if (!hasQty) errs.lines = "Enter at least one quantity";
    articleRows.forEach((r) => {
      const v = hs.quantities[r.articleCode];
      if (!v || v === "") return;
      const n = parseInt(v);
      if (isNaN(n)) errs[`qty_${r.articleCode}`] = "Must be a number";
      else if (n < 0) errs[`qty_${r.articleCode}`] = "Cannot be negative";
    });
    if (hs.sendToLoading && hs.containerNames.length === 0) errs.containers = "Add at least one container";
    hs.setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    const lines = articleRows
      .filter((r) => {
        const v = hs.quantities[r.articleCode];
        return v && parseInt(v) > 0;
      })
      .map((r) => {
        const mode = hs.pricingModes[r.articleCode] ?? "per_bale";
        return {
          articleCode: r.articleCode,
          productName: r.productName,
          quantity: parseInt(hs.quantities[r.articleCode]),
          pricePerBale: mode === "per_kg" ? "0" : hs.sellingPrices[r.articleCode] || "0",
          productionPricePerBale: "0",
          pricingMode: mode,
          ...(mode === "per_kg" ? { pricePerKg: hs.kgPrices[r.articleCode] || "0" } : {}),
        };
      });

    const n = hs.containerNames.length;
    // Warning: check shortages using corrected formula
    // Current stock already excludes bales scanned into current orders.
    const shortages = lines.flatMap((l) => {
      const row = articleRows.find((r) => r.articleCode === l.articleCode);
      if (!row) return [];
      const balance = (row.currentStock ?? 0) - l.quantity * n;
      return balance < 0 ? [{ line: l, balance }] : [];
    });
    if (shortages.length > 0 && hs.sendToLoading) {
      const msgs = shortages.map(({ line, balance }) =>
        t("factory-sales.shortBy", { productName: String(line.productName), abs: String(Math.abs(balance)) })
      );
      hs.toast({
        title: t("factory-sales.stockShortageWarning"),
        description: t("factory-sales.youCanContinueBut", { msgs: String(msgs.join("; ")) }),
        variant: "destructive",
      });
    }

    hs.createMutation.mutate({
      customerId: parseInt(hs.customerId),
      name: hs.proformaName.trim(),
      destination: hs.destination.trim(),
      isActive: hs.isActive,
      lines,
      sendToLoading: hs.sendToLoading,
      containerNames: hs.sendToLoading ? hs.containerNames : [],
    });
  }
  return {
    hs,
    handleQtyChange,
    handleQtyKeyDown,
    applyCatalogSellingPrice,
    applyCatalogProductionPrice,
    updateContainerName,
    addContainer,
    removeContainer,
    handleSubmit,
  };
}

function createHandler({ handleSubmit }: { handleSubmit: () => void }) {
  return (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "s") {
      e.preventDefault();
      handleSubmit();
    }
  };
}
