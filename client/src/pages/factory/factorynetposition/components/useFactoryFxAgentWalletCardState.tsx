// Extracted from ./FactoryFxAgentWalletCard.tsx to keep that module under the source-size cap.
import { throwIfResNotOk } from "@/lib/queryClientGetQueryFn";
import { defined } from "@shared/defined";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";
import { saveErrorToast } from "@/lib/saveErrorToast";
type Choice = { id: number; name: string; code?: string; accountType?: string };

type Wallet = {
  wallet: { id: number; ledgerAccountId: number; accountName: string; accountCode: string };
  state: { usd: string; eur: string; eurBookUsd: string; totalBookUsd: string };
  ledgerBookUsd: string;
  bookDifferenceUsd: string;
  hasOperations: boolean;
  synchronized: boolean;
  currentUsd: string | null;
  currentRateUsdPerEur: string | null;
};

type WalletResponse = {
  setupRequired: boolean;
  asOf?: string;
  currentRate?: string | null;
  wallets: Wallet[];
  candidates: Choice[];
  factorySuppliers?: Choice[];
};

type ReversalHistory = {
  migrationRequired: boolean;
  conversions: Array<{
    id: number;
    date: string;
    usdAmount: string;
    eurAmount: string;
    rate: string;
    actor: string | null;
    reversed: boolean;
    hasLaterSettlement: boolean;
  }>;
};

async function fetchWallets(asOf: string): Promise<WalletResponse> {
  const response = await fetch("/api/factory/fx-agent-wallets?asOf=" + encodeURIComponent(asOf), {
    credentials: "include",
  });
  await throwIfResNotOk(response);
  return response.json();
}

async function fetchWalletConversions(active: Wallet | undefined): Promise<ReversalHistory> {
  const res = await fetch(
    "/api/factory/fx-agent-wallets/" + defined(active, "active FX wallet").wallet.id + "/conversions",
    {
      credentials: "include",
    }
  );
  await throwIfResNotOk(res);
  return res.json();
}

/** `posts` marks operations that post a journal and so carry a request key. */
type WalletWrite = { path: string; body: Record<string, unknown>; posts?: boolean };

/** One key per operation: repeating a request whose answer was lost must not post it twice. */
function useOperationKey() {
  const last = useRef<{ operation: string; key: string } | null>(null);
  return {
    keyFor: ({ path, body }: WalletWrite) => {
      const operation = path + JSON.stringify(body);
      if (last.current?.operation !== operation) last.current = { operation, key: crypto.randomUUID() };
      return last.current.key;
    },
    done: () => {
      last.current = null;
    },
  };
}

export function useFactoryFxAgentWalletCardState({
  asOf,
  readOnly,
  scopeAccountId,
}: {
  asOf: string;
  readOnly: boolean;
  scopeAccountId?: number;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  const { toast } = useToast();
  const { data: user } = useQuery(authenticatedUserQueryOptions());
  // The company role must also allow changes: View Only and Create Only never post FX agent transactions.
  const recordChanges = useExistingRecordChangeAccess();
  const canEdit = ["Admin", "Owner", "Developer"].includes(user?.role || "") && !readOnly && recordChanges.allowed;
  const [accountId, setAccountId] = useState("");
  const [accountSearch, setAccountSearch] = useState("");
  const [walletId, setWalletId] = useState("");
  const [usdAmount, setUsdAmount] = useState("");
  const [eurAmount, setEurAmount] = useState("");
  const [convertRate, setConvertRate] = useState("");
  const [settleRate, setSettleRate] = useState("");
  const [targetKind, setTargetKind] = useState<"factorySupplier" | "ledger">("factorySupplier");
  const [targetId, setTargetId] = useState("");
  const [notes, setNotes] = useState("");
  const [rebaselineReason, setRebaselineReason] = useState("");
  const [open, setOpen] = useState(Boolean(scopeAccountId));

  const { data, isLoading, error } = useQuery<WalletResponse>({
    queryKey: ["/api/factory/fx-agent-wallets", asOf],
    queryFn: () => fetchWallets(asOf),
    staleTime: 30_000,
  });
  const visibleWallets = (data?.wallets || []).filter(
    (w) => scopeAccountId == null || w.wallet.ledgerAccountId === scopeAccountId
  );
  const active = visibleWallets.find((w) => String(w.wallet.id) === walletId) || visibleWallets[0];
  const choices = useMemo(
    () =>
      (data?.candidates || [])
        .filter(
          (a) =>
            (scopeAccountId == null || a.id === scopeAccountId) &&
            (a.name + " " + (a.code || "")).toLowerCase().includes(accountSearch.toLowerCase())
        )
        .slice(0, 100),
    [data?.candidates, accountSearch, scopeAccountId]
  );
  const { data: reversalHistory, isError: reversalHistoryFailed } = useQuery<ReversalHistory>({
    queryKey: ["/api/factory/fx-agent-wallets", active?.wallet.id, "conversions"],
    enabled: Boolean(active) && open,
    queryFn: () => fetchWalletConversions(active),
  });
  const operationKey = useOperationKey();
  const write = useMutation({
    mutationFn: createWriteRequest({ recordChanges, operationKey }),
    onSuccess: () => {
      operationKey.done();
      setNotes("");
      toast({ title: t("factory-books.fxAgentTransactionSaved") });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/fx-agent-wallets"] });
      setRebaselineReason("");
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position"] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.suppliers.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/suppliers/with-balances"] });
      setUsdAmount("");
      setEurAmount("");
    },
    onError: saveErrorToast(toast, { title: t("factory-books.fxTransactionRefused") }),
  });
  return {
    accountId,
    accountSearch,
    active,
    canEdit,
    choices,
    convertRate,
    data,
    error,
    eurAmount,
    isLoading,
    notes,
    open,
    rebaselineReason,
    reversalHistory,
    reversalHistoryFailed,
    scopeAccountId,
    setAccountId,
    setAccountSearch,
    setConvertRate,
    setEurAmount,
    setNotes,
    setOpen,
    setRebaselineReason,
    setSettleRate,
    setTargetId,
    setTargetKind,
    setUsdAmount,
    setWalletId,
    settleRate,
    targetId,
    targetKind,
    usdAmount,
    visibleWallets,
    write,
  };
}

export function FactoryFxAgentWalletCardSection({
  accountId,
  accountSearch,
  choices,
  scopeAccountId,
  setAccountId,
  setAccountSearch,
  write,
}: Pick<
  ReturnType<typeof useFactoryFxAgentWalletCardState>,
  "accountId" | "accountSearch" | "choices" | "scopeAccountId" | "setAccountId" | "setAccountSearch" | "write"
>) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <section className="space-y-2">
      <h4 className="text-sm font-semibold">{t("factory-books.linkAnExistingFx")}</h4>
      {scopeAccountId == null && (
        <Input
          placeholder={t("factory-books.searchAccountNameOr")}
          value={accountSearch}
          onChange={(e) => setAccountSearch(e.target.value)}
        />
      )}
      <Select
        value={(scopeAccountId == null ? accountId : String(scopeAccountId)) || "__none__"}
        onValueChange={(v) => setAccountId(v === "__none__" ? "" : v)}
      >
        <SelectTrigger className="w-full h-10 text-sm" aria-label={t("factory-books.ledgerAccount")}>
          <SelectValue placeholder={t("factory-books.chooseALedgerAccount")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">{t("factory-books.chooseALedgerAccount")}</SelectItem>
          {choices.map((a) => (
            <SelectItem key={a.id} value={String(a.id)}>
              {a.name} ({a.code})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        disabled={write.isPending || !(scopeAccountId || Number(accountId))}
        variant="secondary"
        size="sm"
        onClick={voidAsync(async () => {
          if (
            await confirmAction({
              title: t("factory-books.activateFxWallet2"),
              description: t("factory-books.confirmThisAccountRepresents"),
              confirmText: t("factory-books.activate"),
              tone: "warning",
            })
          ) {
            write.mutate({
              path: "/api/factory/fx-agent-wallets",
              body: { ledgerAccountId: scopeAccountId ?? Number(accountId), confirmUsdSource: true },
            });
          }
        })}
      >
        {t("factory-books.activateFxWallet")}
      </Button>
    </section>
  );
}

function createWriteRequest({
  recordChanges,
  operationKey,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  operationKey: ReturnType<typeof useOperationKey>;
}) {
  return async (operation: WalletWrite) => {
    if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
    const body = operation.posts ? { ...operation.body, requestKey: operationKey.keyFor(operation) } : operation.body;
    return (await apiRequest("POST", operation.path, body)).json();
  };
}
