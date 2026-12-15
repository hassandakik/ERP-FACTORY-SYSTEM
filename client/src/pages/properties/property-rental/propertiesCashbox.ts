import { API } from "@/lib/api/endpoints";
import type { CashAccount } from "./types";

/** The Properties cashbox a rental posting defaults to; other rental modules choose their account. */
export function defaultPropertiesCashboxId(apiBase: string, cashAccounts: CashAccount[]): number | undefined {
  return apiBase === API.properties.rental.path ? cashAccounts.find((a) => a.code === "PROP-RENT-CASH")?.id : undefined;
}
