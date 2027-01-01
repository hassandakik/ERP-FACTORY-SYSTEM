import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { AccountAutocomplete, type CombinedAccount } from "@/components/AccountAutocomplete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/ConfirmHost";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog, vouchersText } from "@/i18n/catalog/vouchers";
import { refreshListsAndWait } from "@/lib/refreshGroups";

type Wallet = { wallet: { id: number; ledgerAccountId: number; accountName: string }; bookDifferenceUsd: string };
type FundingState = ReturnType<typeof useFxWalletFunding>;

/** The posted voucher to link, else the USD source ledger to pay from, else nothing to fund. */
const fundingTarget = (editId: number | null, source: CombinedAccount | null) =>
  editId ? { voucherId: editId } : source ? { sourceId: source.id } : null;

/** Asks the user to confirm the transfer (or the link to an existing payment) before it is posted. */
function confirmFunding(editId: number | null, usd: string, eur: string, wallet: Wallet) {
  return confirmAction({
    title: editId ? vouchersText("vouchers.linkExistingPaymentTo") : vouchersText("vouchers.postUsdToEur"),
    description: vouchersText("vouchers.usdEur", {
      usd,
      eur,
      accountName: wallet.wallet.accountName,
      value: editId ? vouchersText("vouchers.noAdditionalUsdPayment") : vouchersText("vouchers.aNewPaymentVoucher"),
    }),
  });
}

const errorToast = (error: unknown) => ({
  title: vouchersText("vouchers.walletTransferFailed"),
  description: error instanceof Error ? error.message : String(error),
  variant: "destructive" as const,
});

/** Form state, wallet list and the idempotent save for one USD → EUR wallet funding. */
function useFxWalletFunding(accounts: CombinedAccount[], editId: number | null) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [walletId, setWalletId] = useState("");
  const [source, setSource] = useState<CombinedAccount | null>(null);
  const [usd, setUsd] = useState("");
  const [eur, setEur] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const { data } = useQuery<{ wallets: Wallet[] }>({
    queryKey: [API.factory.fxAgentWallets.path, selectedCompany?.id, "funding"],
    enabled: open && !!selectedCompany,
    queryFn: async () => (await apiRequest("GET", API.factory.fxAgentWallets.path)).json(),
  });
  const wallet = data?.wallets.find((w) => String(w.wallet.id) === walletId);
  const sources = accounts.filter(
    (a) => a.type === "ledger" && !data?.wallets.some((w) => w.wallet.ledgerAccountId === a.id)
  );
  async function save() {
    const target = fundingTarget(editId, source);
    if (!wallet || !target || Number(usd) <= 0 || Number(eur) <= 0 || pending) return;
    if (!navigator.onLine) return toast({ title: t("vouchers.walletTransfersRequireAn"), variant: "destructive" });
    const body = { usd, eur, ...target };
    const fingerprint = JSON.stringify([selectedCompany?.id, walletId, body]);
    if (!(await confirmFunding(editId, usd, eur, wallet))) return;
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    setPending(true);
    try {
      const res = await apiRequest("POST", `${API.factory.fxAgentWallets.path}/${walletId}/fund-eur`, {
        ...body,
        requestKey: request.current.key,
      });
      const result = await res.json();
      toast({
        title: t("vouchers.eurWalletFunded"),
        description: vouchersText("vouchers.paymentVoucherIdVoucherid", { voucherId: result.voucherId }),
      });
      await refreshListsAndWait([{}]);
      setOpen(false);
      setUsd("");
      setEur("");
      setWalletId("");
      setSource(null);
      request.current = null;
    } catch (error) {
      toast(errorToast(error));
    } finally {
      setPending(false);
    }
  }
  const fields = { walletId, setWalletId, source, setSource, usd, setUsd, eur, setEur };
  return { ...fields, open, setOpen, pending, wallets: data?.wallets, wallet, sources, save };
}

/** The USD paid and EUR received inputs, with the agreed rate once both are positive. */
function AmountFields({ form }: { form: FundingState }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { usd, eur, setUsd, setEur, pending } = form;
  return (
    <>
      <label className="block text-sm">
        {t("vouchers.usdPaid")}
        <Input
          value={usd}
          onChange={(e) => setUsd(e.target.value.replace(/,/g, ""))}
          inputMode="decimal"
          disabled={pending}
        />
      </label>
      <label className="block text-sm">
        {t("vouchers.eurReceived")}
        <Input
          value={eur}
          onChange={(e) => setEur(e.target.value.replace(/,/g, ""))}
          inputMode="decimal"
          disabled={pending}
        />
      </label>
      {Number(eur) > 0 && Number(usd) > 0 && (
        <p>{tNode("vouchers.agreedUsdEurRate", { value: (Number(usd) / Number(eur)).toFixed(6) })}</p>
      )}
    </>
  );
}

/** Source ledger, destination wallet and amounts for a new transfer or a link to an existing payment. */
function FundingForm({ form, editId }: { form: FundingState; editId: number | null }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { source, setSource, sources, walletId, setWalletId, wallets, wallet, usd, eur, pending, save } = form;
  return (
    <>
      <p className="text-sm">{editId ? t("vouchers.linkThePostedUsd") : t("vouchers.postOneUsdPayment")}</p>
      {!editId && (
        <AccountAutocomplete
          value={source}
          allAccounts={sources}
          placeholder={t("vouchers.usdSourceLedger")}
          onChange={(_, id) => setSource(sources.find((a) => a.id === id) ?? null)}
          disabled={pending}
        />
      )}
      <label className="block text-sm">
        {t("vouchers.destinationEurWallet")}
        <select
          className="block w-full rounded-md border bg-background p-2"
          value={walletId}
          disabled={pending}
          onChange={(e) => setWalletId(e.target.value)}
        >
          <option value="">{t("vouchers.chooseWallet")}</option>
          {wallets?.map((w) => (
            <option key={w.wallet.id} value={w.wallet.id}>
              {w.wallet.accountName}
            </option>
          ))}
        </select>
      </label>
      {wallet && editId && (
        <p className="text-sm">
          {tNode("vouchers.unmatchedUsdLedgerAmount", { bookDifferenceUsd: wallet.bookDifferenceUsd })}
        </p>
      )}
      <AmountFields form={form} />
      <Button
        type="button"
        disabled={pending || !wallet || (!editId && !source) || !(Number(usd) > 0 && Number(eur) > 0)}
        onClick={() => void save()}
      >
        {editId ? t("vouchers.linkPayment") : t("vouchers.postTransfer")}
      </Button>
    </>
  );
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
  const { t } = useModuleTranslation(vouchersCatalog);
  const form = useFxWalletFunding(accounts, editId);
  return (
    <div className="rounded-md border p-3 space-y-3">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          requestPickers();
          form.setOpen(!form.open);
        }}
        disabled={form.pending}
      >
        {editId ? t("vouchers.linkExistingPaymentTo") : t("vouchers.usdEurWalletTransfer")}
      </Button>
      {form.open && <FundingForm form={form} editId={editId} />}
    </div>
  );
}
