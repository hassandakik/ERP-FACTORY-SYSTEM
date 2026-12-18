import Decimal from "decimal.js";
export function createFxBucket() {
  return {
    total: new Decimal(0),
    breakdown: [] as Array<{
      label: string;
      native: string;
      usd: number;
      sourceKey?: string;
      bookUsd?: number;
      currentUsd?: number;
    }>,
  };
}
