/**
 * Shared read-only company-wide FX report. Totals come from Net Position;
 * historical activity is evidence, not realized profit or fabricated postings.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeftRight, ChevronRight, ExternalLink, RefreshCw } from "lucide-react";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { formatNumber } from "@/lib/format";
import { buildFxReportAccounts, hasVisibleFxResult, type FxAccountEvidence, type FxTotalRow } from "./fxReportAccounts";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
export type { FxHistoryBreakdown } from "./fxReportAccounts";

interface FxActivityEntry {
  id: string;
  kind: "voucher" | "rate" | "container" | "supplier_payment" | "supplier_transfer";
  date: string;
  reference: string;
  description: string;
  currency: string;
  nativeAmount: string | null;
  usdAmount: string | null;
  rate: string | null;
  voucherId: number | null;
  sourceKey: string | null;
}
interface FxActivityData {
  companyId: number;
  mode: "erp" | "factory";
  entries: FxActivityEntry[];
  accounts?: FxAccountEvidence[];
  latestRates?: FxActivityEntry[];
  truncated: boolean;
}
type Tab = "accounts" | "transactions" | "rates";
export interface FxHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gain?: FxTotalRow;
  loss?: FxTotalRow;
  scope: "erp" | "factory";
  companyId?: number;
  asOf?: string;
  historical?: boolean;
}
const usd = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
const num = (value: string | null) =>
  value !== null && Number.isFinite(Number(value))
    ? formatNumber(Number(value), { maximumFractionDigits: 8 })
    : "—";
const color = (value: number) =>
  value > 0 ? "text-success-soft-foreground" : value < 0 ? "text-destructive-soft-foreground" : "text-foreground";
const eventLabels: Record<FxActivityEntry["kind"], string> = {
  voucher: "Voucher",
  rate: "Saved rate",
  container: "Container",
  supplier_payment: "Supplier payment",
  supplier_transfer: "Supplier transfer",
};
function sourceLink(key: string | null | undefined, factory: boolean): string | null {
  if (!key) return null;
  const [kind, rawId] = key.split(":");
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (kind === "ledger") return `${factory ? "/factory" : ""}/ledger-monthly/${id}`;
  if (kind === "bank") return factory ? "/factory/accounts" : "/accounts";
  if (kind === "customer") return factory ? `/factory/parties?section=customers&customerId=${id}` : "/customers";
  if (kind === "supplier") return factory ? `/factory/parties?section=suppliers&supplierId=${id}` : "/suppliers";
  return null;
}

function useFxData(props: FxHistoryDialogProps, view: Tab, from = "", to = "", source = "", enabled = true) {
  const { companyId, scope, open, asOf } = props;
  const endpoint =
    scope === "factory" ? "/api/factory/net-position/fx-activity" : "/api/accounts/multi-currency/fx-activity";
  return useQuery<FxActivityData>({
    queryKey: companyQueryKey(endpoint, companyId, scope, view, from, to, source, asOf || ""),
    enabled: open && enabled && companyId != null,
    queryFn: async () => {
      const params = new URLSearchParams({ view });
      if (from) params.set("from", from);
      const cutoff = asOf && (!to || to > asOf) ? asOf : to;
      if (cutoff) params.set("to", cutoff);
      if (source) params.set("sourceKey", source);
      const response = await fetch(`${endpoint}?${params}`, { credentials: "include" });
      if (!response.ok) {
        const raw = await response.text();
        let message = raw;
        try {
          message = JSON.parse(raw)?.message || raw;
        } catch {
          /* plain response */
        }
        throw new Error(message);
      }
      const result: FxActivityData = await response.json();
      if (result.companyId !== companyId || result.mode !== scope)
        throw new Error("Company context changed. Reopen the FX report.");
      return result;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function FxHistoryDialog(props: FxHistoryDialogProps) {
  const { open, onOpenChange, gain, loss, scope, asOf } = props;
  const factory = scope === "factory";
  const [tab, setTab] = useState<Tab>("accounts");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [source, setSource] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const catalog = useFxData(props, "accounts");
  const activity = useFxData(
    props,
    tab === "rates" ? "rates" : "transactions",
    from,
    to,
    tab === "transactions" ? source : "",
    tab !== "accounts"
  );
  const accounts = useMemo(() => buildFxReportAccounts(gain, loss, catalog.data?.accounts), [gain, loss, catalog.data]);
  const names = useMemo(() => new Map(accounts.map((a) => [a.sourceKey, a.label])), [accounts]);
  const visible = accounts.filter(
    (a) =>
      hasVisibleFxResult(a) &&
      `${a.label} ${a.currencies.join(" ")}`.toLowerCase().includes(search.trim().toLowerCase())
  );
  const totalGain = gain?.value ?? 0;
  const totalLoss = loss?.value ?? 0;
  const hasSnapshotFx = !props.historical || Boolean(gain || loss);
  const net = Math.round((totalGain - totalLoss) * 100) / 100;
  const active = tab === "accounts" ? catalog : activity;
  const entries = activity.data?.entries ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[96vw] max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        data-testid="dialog-fx-history"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5" /> FX Gain & Loss
          </DialogTitle>
          <DialogDescription>
            All company accounts · {factory ? "Factory" : "ERP"}
            {asOf ? ` · As of ${asOf}` : ""} · USD
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 sm:gap-3">
          {[
            { label: "Total gains", value: totalGain, tint: color(totalGain) },
            { label: "Total losses", value: totalLoss === 0 ? 0 : -totalLoss, tint: color(-totalLoss) },
            { label: "Net FX result", value: net, tint: color(net) },
          ].map((item) => (
            <div key={item.label} className="min-w-0 rounded-lg border p-2 sm:p-4">
              <div className="text-xs text-muted-foreground">{item.label}</div>
              <div className={`font-semibold tabular-nums text-sm sm:text-xl break-words ${item.tint}`}>
                {hasSnapshotFx ? usd(item.value) : "—"}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1 items-center border-b pb-2">
          <ToggleGroup aria-label="FX history view">
            {(
              [
                ["accounts", "Accounts"],
                ["transactions", "Transaction history"],
                ["rates", "Exchange rates"],
              ] as const
            ).map(([value, label]) => (
              <ToggleGroupItem pressed={tab === value} key={value} onClick={() => setTab(value)}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="ms-auto"
            title="Refresh recorded evidence"
            onClick={() => {
              void catalog.refetch();
              if (tab !== "accounts") void activity.refetch();
            }}
            disabled={active.isFetching || props.companyId == null}
          >
            <RefreshCw className="h-4 w-4" />
            <span className="sr-only">Refresh</span>
          </Button>
        </div>
        <div className="min-h-0 overflow-y-auto space-y-3 pe-1">
          {active.isLoading && (
            <div className="space-y-2">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          )}
          {active.error && (
            <p role="alert" className="text-sm text-destructive">
              Could not load complete FX evidence: {(active.error as Error).message}
            </p>
          )}
          {tab === "accounts" ? (
            <>
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search any account or currency..."
                aria-label="Search accounts"
              />
              <div className="rounded-md border divide-y">
                <div className="flex items-center justify-between px-3 py-2 text-xs text-muted-foreground">
                  <span>Account</span>
                  <span>Unrealized gain / loss</span>
                </div>
                {visible.map((account) => {
                  const result = (account.gain ?? 0) - (account.loss ?? 0);
                  const href = sourceLink(account.sourceKey, factory);
                  const expanded = selected === account.sourceKey;
                  return (
                    <div key={account.sourceKey}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        className="w-full flex items-center justify-between gap-3 text-start px-3 py-3 hover:bg-muted/40"
                        onClick={() => setSelected(expanded ? "" : account.sourceKey)}
                      >
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium break-words">{account.label}</span>
                          <span className="block text-xs text-muted-foreground">
                            {account.currencies.join(", ") || "Foreign currency"}
                          </span>
                        </span>
                        <span className={`text-sm font-medium tabular-nums text-end shrink-0 ${color(result)}`}>
                          {usd(result)}
                        </span>
                        <ChevronRight
                          className={`w-4 h-4 shrink-0 text-muted-foreground ${expanded ? "rotate-90" : ""}`}
                        />
                      </button>
                      {expanded && (
                        <div className="px-4 pb-3 pt-1 bg-muted/20 space-y-2 text-sm">
                          {account.details.map((detail, index) => (
                            <div key={index} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <span>
                                <span className="block text-xs text-muted-foreground">Book USD value</span>
                                {detail.bookUsd == null ? "—" : usd(detail.bookUsd)}
                              </span>
                              <span>
                                <span className="block text-xs text-muted-foreground">Revalued USD value</span>
                                {detail.currentUsd == null ? "—" : usd(detail.currentUsd)}
                              </span>
                              {detail.native && (
                                <span>
                                  <span className="block text-xs text-muted-foreground">Native balance</span>
                                  {detail.native}
                                </span>
                              )}
                            </div>
                          ))}
                          <div className="flex flex-wrap gap-2 items-center">
                            {!account.sourceKey.startsWith("unlinked:") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSource(account.sourceKey);
                                  setFrom("");
                                  setTo("");
                                  setTab("transactions");
                                }}
                              >
                                View transactions
                              </Button>
                            )}
                            {href && (
                              <a
                                className="inline-flex gap-1 items-center text-primary hover:underline"
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Open account <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {!visible.length && !catalog.isLoading && (
                  <p className="text-center text-sm text-muted-foreground p-5">
                    {search.trim()
                      ? "No matching accounts with an FX gain or loss."
                      : "No accounts with a non-zero net FX gain or loss."}
                  </p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {hasSnapshotFx
                  ? "Totals reconcile to the selected Net Position."
                  : "This historical report does not provide a separate unrealized FX valuation."}{" "}
                Only accounts with a non-zero net unrealized FX amount are shown. Transaction history remains available
                for all recorded foreign-currency accounts.
              </p>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 items-end">
                {tab === "transactions" && (
                  <label className="text-xs text-muted-foreground flex-1 min-w-[160px]">
                    Account
                    <select
                      className="block h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                    >
                      <option value="">All company accounts</option>
                      {accounts
                        .filter((a) => !a.sourceKey.startsWith("unlinked:"))
                        .map((a) => (
                          <option key={a.sourceKey} value={a.sourceKey}>
                            {a.label}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label className="text-xs text-muted-foreground">
                  From
                  <Input type="date" value={from} max={to || asOf} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className="text-xs text-muted-foreground">
                  To
                  <Input
                    type="date"
                    value={to}
                    min={from || undefined}
                    max={asOf}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFrom("");
                    setTo("");
                    setSource("");
                  }}
                >
                  Clear
                </Button>
              </div>
              {tab === "rates" && Boolean(activity.data?.latestRates?.length) && (
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">Latest saved rates {to ? `through ${to}` : ""}</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {activity.data?.latestRates?.map((rate) => (
                      <div key={rate.id} className="rounded-md border p-3">
                        <div className="text-xs text-muted-foreground">{rate.reference}</div>
                        <div className="font-semibold tabular-nums">{num(rate.rate)}</div>
                        <div className="text-xs text-muted-foreground">{rate.date}</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {factory
                      ? "Rates saved in Factory Settings (USD per foreign unit)."
                      : "Stored currency pairs; conflicting quotes may require review."}
                  </p>
                  <h3 className="text-sm font-medium">Rate history</h3>
                </section>
              )}
              <div className="rounded-md border overflow-x-auto">
                <MobileCardsTable className="w-full text-start text-sm">
                  <thead className="bg-muted/50 text-muted-foreground text-xs">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">{tab === "rates" ? "Currency / quote" : "Account / transaction"}</th>
                      {tab === "transactions" && <th className="px-3 py-2 text-end">Amount</th>}
                      <th className="px-3 py-2 text-end">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {entries.map((entry) => {
                      const href = entry.voucherId
                        ? `${factory ? "/factory" : ""}/voucher-detail/${entry.voucherId}`
                        : sourceLink(entry.sourceKey, factory);
                      return (
                        <tr key={entry.id} title={entry.description} data-testid={`row-fx-event-${entry.id}`}>
                          <td className="px-3 py-2 whitespace-nowrap tabular-nums">{entry.date}</td>
                          <td className="px-3 py-2">
                            <span className="block font-medium">
                              {tab === "rates"
                                ? entry.reference
                                : (entry.sourceKey && names.get(entry.sourceKey)) || eventLabels[entry.kind]}
                            </span>
                            {tab === "transactions" && (
                              <span className="block text-xs text-muted-foreground">
                                {href ? (
                                  <a
                                    href={href}
                                    className="text-primary hover:underline"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {entry.reference} <ExternalLink className="w-3 h-3 inline" />
                                  </a>
                                ) : (
                                  entry.reference
                                )}
                              </span>
                            )}
                            {tab === "rates" && (
                              <span className="block text-xs text-muted-foreground">{entry.description}</span>
                            )}
                          </td>
                          {tab === "transactions" && (
                            <td className="px-3 py-2 text-end tabular-nums whitespace-nowrap">
                              {num(entry.nativeAmount)} {entry.currency}
                              {entry.usdAmount !== null && (
                                <span className="block text-xs text-muted-foreground">
                                  {usd(Number(entry.usdAmount))} recorded USD
                                </span>
                              )}
                            </td>
                          )}
                          <td className="px-3 py-2 text-end tabular-nums">{num(entry.rate)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </MobileCardsTable>
                {!entries.length && !activity.isLoading && (
                  <p className="p-5 text-center text-sm text-muted-foreground">
                    No recorded entries in this date range.
                  </p>
                )}
              </div>
              {activity.data?.truncated && (
                <p className="text-xs text-warning-soft-foreground">
                  More records exist. Narrow the date range to see older entries.
                </p>
              )}
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground border-t pt-2">
          Unrealized FX valuation · Reporting only. Transaction history and saved rates are evidence, not separate FX
          profit postings.
        </p>
      </DialogContent>
    </Dialog>
  );
}
