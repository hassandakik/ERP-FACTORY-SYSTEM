// Shared types and request helper for the Production Bonus category-rate settings.
import { API } from "@/lib/api/endpoints";
import { factoryApiRequest } from "@/lib/factoryApi";

export interface CategoryRate {
  id: number;
  categoryKey: string;
  categoryLabel: string;
  effectiveFrom: string;
  enabled: boolean;
  ratePerExtraBale: string;
  note?: string | null;
  createdAt?: string;
}
export interface CategoryResponse {
  currency: string;
  categories: Array<{ categoryKey: string; categoryLabel: string; effective: CategoryRate | null }>;
  history: CategoryRate[];
  historyTruncated: boolean;
  configuredForPayments: boolean;
}

export const categoryRatesEndpoint = API.factory.productionTargetBonusCategoryRates.path;

export async function categoryRatesApi<T>(method: "GET" | "POST", url: string, body?: unknown): Promise<T> {
  const response = await factoryApiRequest(method, url, body);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "Category bonus settings request failed");
  }
  return response.json() as Promise<T>;
}
