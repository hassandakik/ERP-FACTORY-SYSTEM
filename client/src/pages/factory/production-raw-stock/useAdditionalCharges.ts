import { useState } from "react";
import type { AdditionalCharge } from "./offloadDialogTypes";
import { containerChargeRate, loadChargeRate } from "./useChargeRate";

/** The offload's extra charge rows, each with its own currency and exchange rate. */
export function useAdditionalCharges(currencyCode: string, fxRateToUsd: string) {
  const [additionalCharges, setAdditionalCharges] = useState<AdditionalCharge[]>([]);

  const handleAddAdditionalCharge = () => {
    setAdditionalCharges((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        description: "",
        amount: "",
        currencyCode: "USD",
        fxRate: "1",
        fxRateLoading: false,
        fxRateManual: false,
        ledgerAccountId: "",
      },
    ]);
  };

  const handleRemoveAdditionalCharge = (id: string) => {
    setAdditionalCharges((prev) => prev.filter((c) => c.id !== id));
  };

  const handleUpdateAdditionalCharge = (id: string, field: string, value: string) => {
    if (field === "currencyCode") {
      const patch = (rate: Pick<AdditionalCharge, "fxRate" | "fxRateLoading" | "fxRateManual">) =>
        setAdditionalCharges((prev) =>
          prev.map((c) =>
            c.id === id && (rate.fxRateLoading || c.currencyCode === value) ? { ...c, currencyCode: value, ...rate } : c
          )
        );
      if (value === "USD") {
        setAdditionalCharges((prev) =>
          prev.map((c) =>
            c.id === id ? { ...c, currencyCode: "USD", fxRate: "1", fxRateLoading: false, fxRateManual: false } : c
          )
        );
        return;
      }
      patch({ fxRate: "", fxRateLoading: true, fxRateManual: false });
      void loadChargeRate(value, containerChargeRate(value, currencyCode, fxRateToUsd)).then((fxRate) =>
        patch({ fxRate, fxRateLoading: false, fxRateManual: !fxRate })
      );
      return;
    }
    setAdditionalCharges((prev) => prev.map((c) => (c.id === id ? { ...c, [field]: value } : c)));
  };

  return {
    additionalCharges,
    setAdditionalCharges,
    handleAddAdditionalCharge,
    handleRemoveAdditionalCharge,
    handleUpdateAdditionalCharge,
  };
}
