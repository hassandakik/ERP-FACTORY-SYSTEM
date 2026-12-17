import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useToast } from "@/hooks/use-toast";
import { AccountAutocomplete, type CombinedAccount } from "@/components/AccountAutocomplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";

type Wallet = { wallet: { id: number; ledgerAccountId: number; accountName: string }; bookDifferenceUsd: string };
type FundingValues = { walletId: string; source: CombinedAccount | null; usd: string; eur: string };
const EMPTY: FundingValues = { walletId: "", source: null, usd: "", eur: "" };

/** The posted payment to link when editing, else the USD source ledger to pay from. */
function fundingTarget(editId: number | null, source: CombinedAccount | null) {
  if (editId) return { voucherId: editId };
  return source ? { sourceId: source.id } : null;
}

function confirmFunding(editId: number | null, form: FundingValues, wallet: Wallet) {
  const effect = editId ? "No additional USD payment will be posted." : "A new payment voucher will be posted.";
  return confirmAction({
    title: editId ? "Link existing payment to EUR wallet" : "Post USD to EUR wallet transfer",
    description: `USD ${form.usd} → EUR ${form.eur}, ${wallet.wallet.accountName}. ${effect}`,
  });
}

export function FxWalletFundingPanel({
  accounts,
  editId,
  requestPickers,
}: {
  accounts: CombinedAccount[];
  editId: number | null;
  requestPickers: () => void;
}) {
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FundingValues>(EMPTY);
  const [pending, setPending] = useState(false);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const { data } = useQuery<{ wallets: Wallet[] }>({
    queryKey: [erpEndpoints.fxAgentWallets, selectedCompany?.id, "funding"],
    enabled: open && !!selectedCompany,
    queryFn: async () => (await apiRequest("GET", erpEndpoints.fxAgentWallets)).json(),
  });
  const wallet = data?.wallets.find((w) => String(w.wallet.id) === form.walletId);
  const sources = accounts.filter(
    (a) => a.type === "ledger" && !data?.wallets.some((w) => w.wallet.ledgerAccountId === a.id)
  );
  async function save() {
    const target = fundingTarget(editId, form.source);
    if (!wallet || !target || Number(form.usd) <= 0 || Number(form.eur) <= 0 || pending) return;
    if (!navigator.onLine)
      return toast({ title: "Wallet transfers require an online connection", variant: "destructive" });
    const body = { usd: form.usd, eur: form.eur, ...target };
    const fingerprint = JSON.stringify([selectedCompany?.id, form.walletId, body]);
    if (!(await confirmFunding(editId, form, wallet))) return;
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setPending(true);
    try {
      const path = erpEndpoints.fundEurWallet(form.walletId);
      const result = await (await apiRequest("POST", path, { ...body, requestKey: request.current.key })).json();
      toast({ title: "EUR wallet funded", description: "Payment voucher ID " + result.voucherId });
      await queryClient.invalidateQueries();
      setOpen(false);
      setForm(EMPTY);
      request.current = null;
    } catch (error) {
      const description = error instanceof Error ? error.message : String(error);
      toast({ title: "Wallet transfer failed", description, variant: "destructive" });
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="rounded-md border p-3 space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          requestPickers();
          setOpen(!open);
        }}
        disabled={pending}
      >
        {editId ? "Link existing payment to EUR wallet" : "USD → EUR Wallet Transfer"}
      </Button>
      {open && <FundingForm {...{ editId, sources, wallets: data?.wallets, wallet, form, setForm, pending, save }} />}
    </div>
  );
}

type FundingFormProps = {
  editId: number | null;
  sources: CombinedAccount[];
  wallets: Wallet[] | undefined;
  wallet: Wallet | undefined;
  form: FundingValues;
  setForm: (update: (form: FundingValues) => FundingValues) => void;
  pending: boolean;
  save: () => Promise<unknown>;
};

function FundingChoices({ editId, sources, wallets, wallet, form, setForm, pending }: FundingFormProps) {
  return (
    <>
      {!editId && (
        <AccountAutocomplete
          value={form.source}
          allAccounts={sources}
          placeholder="USD source ledger"
          onChange={(_, id) => setForm((f) => ({ ...f, source: sources.find((a) => a.id === id) ?? null }))}
          disabled={pending}
        />
      )}
      <label className="block text-sm">
        Destination EUR wallet
        <select
          className="block w-full rounded-md border bg-background p-2"
          value={form.walletId}
          disabled={pending}
          onChange={(e) => setForm((f) => ({ ...f, walletId: e.target.value }))}
        >
          <option value="">Choose wallet</option>
          {wallets?.map((w) => (
            <option key={w.wallet.id} value={w.wallet.id}>
              {w.wallet.accountName}
            </option>
          ))}
        </select>
      </label>
      {wallet && editId && <p className="text-sm">Unmatched USD ledger amount: {wallet.bookDifferenceUsd}</p>}
    </>
  );
}

function FundingForm(props: FundingFormProps) {
  const { editId, wallet, form, setForm, pending, save } = props;
  const usd = Number(form.usd);
  const eur = Number(form.eur);
  return (
    <>
      <p className="text-sm">
        {editId
          ? "Link the posted USD payment without creating another voucher."
          : "Post one USD payment and credit the actual EUR received."}
      </p>
      <FundingChoices {...props} />
      <label className="block text-sm">
        USD paid
        <Input
          value={form.usd}
          onChange={(e) => setForm((f) => ({ ...f, usd: e.target.value.replace(/,/g, "") }))}
          inputMode="decimal"
          disabled={pending}
        />
      </label>
      <label className="block text-sm">
        EUR received
        <Input
          value={form.eur}
          onChange={(e) => setForm((f) => ({ ...f, eur: e.target.value.replace(/,/g, "") }))}
          inputMode="decimal"
          disabled={pending}
        />
      </label>
      {eur > 0 && usd > 0 && <p>Agreed USD/EUR rate: {(usd / eur).toFixed(6)}</p>}
      <Button
        type="button"
        disabled={pending || !wallet || (!editId && !form.source) || !(usd > 0 && eur > 0)}
        onClick={() => void save()}
      >
        {editId ? "Link payment" : "Post transfer"}
      </Button>
    </>
  );
}
