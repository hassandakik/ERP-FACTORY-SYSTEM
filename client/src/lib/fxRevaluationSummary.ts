/**
 * What the automatic FX revaluation did after a rate save
 * (POST /api/exchange-rates returns it as `fxRevaluation`), in one sentence
 * for the save toast.
 */
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { currencyText } from "@/i18n/catalog/currency";
import { refreshLists } from "@/lib/refreshGroups";

type FxRevaluationOutcome = {
  status?: "posted" | "nothing_to_post" | "skipped" | "failed";
  reason?: string;
  voucherNumber?: string;
  netGainUsd?: string;
  lines?: unknown[];
  unresolvedAccounts?: string[];
};

export async function readFxRevaluation(response: Response): Promise<FxRevaluationOutcome | null> {
  try {
    const body = (await response.clone().json()) as { fxRevaluation?: FxRevaluationOutcome };
    return body?.fxRevaluation ?? null;
  } catch {
    return null;
  }
}

export function fxRevaluationSummary(outcome: FxRevaluationOutcome | null): {
  description: string;
  problem: boolean;
} {
  if (!outcome) return { description: currencyText("currency.rateDependentUsdViews"), problem: false };
  const unresolved = outcome.unresolvedAccounts ?? [];
  const more = unresolved.length > 5 ? ` and ${unresolved.length - 5} more` : "";
  const unresolvedNote = unresolved.length
    ? ` ${currencyText("currency.notRevaluedOriginalCurrency", { unresolved: unresolved.slice(0, 5).join(", "), more })}`
    : "";
  if (outcome.status === "posted") {
    const net = Number(outcome.netGainUsd ?? 0);
    const amount = formatNumber(Math.abs(net), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const result = net > 0 ? `FX gain $${amount}` : net < 0 ? `FX loss $${amount}` : "no net gain or loss";
    const count = outcome.lines?.length ?? 0;
    const voucher = outcome.voucherNumber ?? "";
    return {
      description: currencyText("currency.fxRevaluationPostedFor", {
        voucher,
        count: String(count),
        result,
        unresolvedNote,
      }),
      problem: unresolved.length > 0,
    };
  }
  if (outcome.status === "nothing_to_post") {
    return {
      description: currencyText("currency.balancesAreAlreadyAt", { unresolvedNote }),
      problem: unresolved.length > 0,
    };
  }
  const reason = outcome.reason || "unknown reason";
  return {
    description: currencyText("currency.theRateWasSaved", { reason, unresolvedNote }),
    problem: true,
  };
}

const POSTED_JOURNAL_QUERY_FAMILIES = [
  API.vouchers.root.path,
  API.daybook.root.path,
  "/api/accounts",
  API.ledgerAccounts.list.path,
  API.bankAccounts.list.path,
  API.customers.list.path,
  "/api/stats",
];

/** A posted revaluation is a new Journal: refresh the voucher and ledger lists too. */
export function refreshAfterFxRevaluation(outcome: FxRevaluationOutcome | null): void {
  if (outcome?.status !== "posted") return;
  refreshLists([
    {
      predicate: (query) => {
        const key = String(query.queryKey[0] ?? "");
        return POSTED_JOURNAL_QUERY_FAMILIES.some((family) => key.startsWith(family));
      },
    },
  ]);
}
