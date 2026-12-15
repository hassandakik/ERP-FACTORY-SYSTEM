import { useSackReviewGuard } from "./useSackReviewGuard";
import { useState, useMemo } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction, promptText } from "@/components/ConfirmHost";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { localISODate } from "./retailSupplierImportSpreadsheet";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

type Account = { id: number; name: string; type: "bank" | "cash" };
type Payment = {
  paymentId: number;
  amount: string;
  paymentDate: string;
  transferReference: string;
  reversed: boolean;
  factoryVoucherId: number;
  retailVoucherId: number;
  factoryReversalVoucherId: number | null;
  retailReversalVoucherId: number | null;
};
export type SackSettlement = {
  paymentAvailable: boolean;
  paymentAccounts: { factory: Account[]; retail: Account[] };
  settlement: {
    paid: string;
    factoryOutstanding: string;
    retailOutstanding: string;
    remainingByReceipt: Record<string, string>;
    unallocatedPartyActivity: boolean;
    payments: Payment[];
  };
};
const accountKey = (a: Account) => a.type + ":" + a.id;
const cents = (input: string) => {
  if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
};
const format = (n: bigint) => String(n / 100n) + "." + String(n % 100n).padStart(2, "0");
type PaymentProps = {
  data: SackSettlement;
  companyId: number;
  sackId: number;
  disabled: boolean;
  refreshing?: boolean;
  canApproveInFactory: boolean;
  onChanged: () => Promise<unknown>;
};
export function RetailSackPayments(props: PaymentProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const view = usePayment(props);
  const { data, canPay, access, post } = view;
  if (!access.reconcile) return null;
  return (
    <section className="space-y-3 rounded border p-3">
      <h4 className="font-medium">{t("retail.retailSackPayments.paymentsOnThisDispatch")}</h4>
      <p className="text-sm">
        {tNode("retail.retailSackPayments.pairedPaymentsUsdFactoryBalanceUsd", {
          paid: data.settlement.paid,
          factoryOutstanding: data.settlement.factoryOutstanding,
          retailOutstanding: data.settlement.retailOutstanding,
        })}
      </p>
      {data.settlement.unallocatedPartyActivity && (
        <p role="alert" className="text-sm">
          {t("retail.retailSackPayments.thePartyLedgerHasUnallocatedActivity")}
        </p>
      )}
      {data.settlement.payments.map((p) => (
        <PaymentHistoryLine key={p.paymentId} view={view} p={p} />
      ))}
      {canPay &&
        !data.settlement.unallocatedPartyActivity &&
        Object.values(data.settlement.remainingByReceipt).some((v) => (cents(v) ?? 0n) > 0n) && (
          <NewPayment view={view} />
        )}
      {post.isError && (
        <p role="alert" className="text-sm text-destructive">
          {post.error.message}
        </p>
      )}
    </section>
  );
}

function allocatePayment(amounts: Record<string, string>, remaining: Record<string, string>) {
  const allocations = Object.entries(amounts).filter(([, value]) => value.trim() !== "" && cents(value) !== 0n);
  const valid =
    allocations.length > 0 &&
    allocations.every(([id, v]) => {
      const amount = cents(v);
      return amount !== null && amount <= (cents(remaining[id] ?? "0") ?? 0n);
    });
  const total = format(allocations.reduce((n, [, v]) => n + (cents(v) ?? 0n), 0n));
  return { allocations, valid, total };
}

function usePaymentPost(canPay: boolean, sackId: number, onSuccess: () => Promise<void>) {
  return useMutation({
    mutationFn: async (action: { path: string; body: Record<string, unknown> }) => {
      if (!canPay) throw Error("Reopen this sack in its Retail company");
      return (await apiRequest("POST", `/api/retail/sack-intake/${sackId}/${action.path}`, action.body)).json();
    },
    onSuccess,
  });
}

function usePayment({
  data,
  companyId,
  sackId,
  disabled,
  refreshing = false,
  canApproveInFactory,
  onChanged,
}: PaymentProps) {
  const access = useSackOperatorAccess(companyId);
  const canPay = access.financialApproval && canApproveInFactory && data.paymentAvailable;
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [retail, setRetail] = useState(""),
    [factory, setFactory] = useState("");
  const [date, setDate] = useState(localISODate),
    [reference, setReference] = useState(""),
    [evidence, setEvidence] = useState("");
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());
  const { allocations, valid, total } = allocatePayment(amounts, data.settlement.remainingByReceipt);
  const changed = () => setAttempt(crypto.randomUUID());
  const identity = useMemo(() => ({ sackId, data, attempt }), [sackId, data, attempt]);
  const reviewIsCurrent = useSackReviewGuard(companyId, canPay && !disabled && !refreshing, identity);
  const post = usePaymentPost(canPay, sackId, async () => {
    changed();
    setAmounts({});
    setReference("");
    setEvidence("");
    await Promise.all([
      onChanged(),
      ...[
        "retail-inventory-reconciliation",
        "retail-sack-factory-reconciliation",
        API.vouchers.root.path,
        API.daybook.root.path,
        API.suppliers.list.path,
        API.customers.list.path,
      ].map((k) => queryClient.invalidateQueries({ queryKey: [k] })),
    ]);
  });
  const editLocked = disabled || post.isPending || !canPay;
  const locked = editLocked || refreshing;

  return {
    data,
    access,
    canPay,
    post,
    editLocked,
    locked,
    amounts,
    setAmounts,
    retail,
    setRetail,
    setDate,
    setReference,
    setEvidence,
    factory,
    setFactory,
    date,
    reference,
    evidence,
    attempt,
    reviewIsCurrent,
    changed,
    total,
    allocations,
    valid,
  };
}
type PaymentView = ReturnType<typeof usePayment>;

function PaymentHistoryLine({ view, p }: { view: PaymentView; p: Payment }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const { canPay, locked } = view;
  return (
    <div className="rounded border p-2 text-sm">
      <p>
        {tNode("retail.retailSackPayments.usd", {
          paymentDate: p.paymentDate,
          transferReference: p.transferReference,
          amount: p.amount,
        })}
      </p>
      <p>
        {tNode("retail.retailSackPayments.factoryVoucherRetailVoucher", {
          factoryVoucherId: p.factoryVoucherId,
          retailVoucherId: p.retailVoucherId,
        })}
      </p>
      {p.reversed ? (
        <p>
          {tNode("retail.retailSackPayments.reversedByFactoryVoucherAndRetail", {
            factoryReversalVoucherId: p.factoryReversalVoucherId,
            retailReversalVoucherId: p.retailReversalVoucherId,
          })}
        </p>
      ) : (
        canPay && (
          <Button size="sm" variant="outline" disabled={locked} onClick={voidAsync(() => reversePayment(view, p))}>
            {t("retail.retailSackPayments.reversePayment")}
          </Button>
        )
      )}
    </div>
  );
}

async function reversePayment(view: PaymentView, p: Payment) {
  const { post, reviewIsCurrent, attempt } = view;

  const reversalDate = await promptText({
    title: "Reversal date",
    description: "Enter the accounting date (YYYY-MM-DD).",
    label: "Date (YYYY-MM-DD)",
  });
  if (!reversalDate || !reviewIsCurrent()) return;
  const reason = await promptText({
    title: "Reason for reversing this payment",
    label: "Reason",
    minLength: 10,
    description: "Explain the correction in at least 10 characters.",
  });
  if (!reason || reason.trim().length < 10 || !reviewIsCurrent()) return;
  if (
    (await confirmAction({
      title: "Reverse both payment vouchers?",
      description: `Reverse USD ${p.amount} for ${p.transferReference} in both companies on ${reversalDate}.`,
      confirmText: "Reverse both vouchers",
      tone: "warning",
    })) &&
    reviewIsCurrent()
  )
    post.mutate({
      path: `factory-payment/${p.paymentId}/reverse`,
      body: { requestKey: attempt, reversalDate, reason, confirmRetailReversal: true, confirmFactoryReversal: true },
    });
}

function NewPayment({ view }: { view: PaymentView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const {
    data,
    locked,
    valid,
    date,
    retail,
    setRetail,
    factory,
    setFactory,
    reference,
    evidence,
    total,
    changed,
    amounts,
    setAmounts,
  } = view;
  return (
    <details>
      <summary className="cursor-pointer">{t("retail.retailSackPayments.recordAPayment")}</summary>
      <fieldset disabled={view.editLocked} className="grid gap-2 mt-2 sm:grid-cols-2">
        {accountPicker("Paid from Retail", data.paymentAccounts.retail, retail, setRetail, changed)}
        {accountPicker("Received by Factory", data.paymentAccounts.factory, factory, setFactory, changed)}
        <PaymentEvidence view={view} />
        {Object.entries(data.settlement.remainingByReceipt)
          .filter(([, v]) => (cents(v) ?? 0n) > 0n)
          .map(([id, balance]) => (
            <label key={id}>
              {tNode("retail.retailSackPayments.receiptUsdDue", { id, balance })}
              <Input
                inputMode="decimal"
                placeholder={t("retail.retailSackPayments.amountToApply")}
                value={amounts[id] ?? ""}
                onChange={(e) => {
                  const amount = e.currentTarget.value;
                  setAmounts((old) => ({ ...old, [id]: amount }));
                  changed();
                }}
              />
            </label>
          ))}
      </fieldset>
      <Button
        className="mt-2"
        disabled={
          locked || !valid || !date || !factory || !retail || reference.trim().length < 5 || evidence.trim().length < 8
        }
        onClick={voidAsync(() => recordPayment(view))}
      >
        {tNode("retail.retailSackPayments.recordUsd", { total })}
      </Button>
    </details>
  );
}

async function recordPayment(view: PaymentView) {
  const { data, retail, factory, total, date, reviewIsCurrent, post, attempt, reference, evidence, allocations } = view;

  const f = data.paymentAccounts.factory.find((a) => accountKey(a) === factory),
    r = data.paymentAccounts.retail.find((a) => accountKey(a) === retail);
  if (
    f &&
    r &&
    (await confirmAction({
      title: "Confirm the transfer in both companies?",
      description: `Record USD ${total} paid from ${r.name} and received into ${f.name} on ${date}. Confirm both cash movements occurred.`,
      confirmText: "Post paired payment",
      tone: "warning",
    })) &&
    reviewIsCurrent()
  )
    post.mutate({
      path: "factory-payment",
      body: {
        requestKey: attempt,
        paymentDate: date,
        amount: total,
        transferReference: reference,
        confirmationEvidence: evidence,
        factoryCash: { id: f.id, type: f.type },
        retailCash: { id: r.id, type: r.type },
        allocations: allocations.map(([id, v]) => ({ receiptId: Number(id), amount: v })),
        confirmRetailPayment: true,
        confirmFactoryReceipt: true,
      },
    });
}
function accountPicker(
  label: string,
  choices: Account[],
  value: string,
  select: (v: string) => void,
  changed: () => void
) {
  return (
    <label className="text-sm">
      {label}
      <select
        className="w-full rounded-md border h-10 bg-background px-2"
        value={value}
        onChange={(e) => {
          select(e.target.value);
          changed();
        }}
      >
        <option value="">{retailText("retail.retailSackPayments.chooseAnAccount")}</option>
        {choices.map((a) => (
          <option key={accountKey(a)} value={accountKey(a)}>
            {a.name} ({a.type})
          </option>
        ))}
      </select>
    </label>
  );
}

function PaymentEvidence({ view }: { view: PaymentView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { date, setDate, reference, setReference, evidence, setEvidence, changed } = view;
  return (
    <>
      <label>
        {t("retail.retailSackPayments.paymentDate")}
        <Input
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            changed();
          }}
        />
      </label>
      <label>
        {t("retail.retailSackPayments.transferReference")}
        <Input
          value={reference}
          maxLength={160}
          onChange={(e) => {
            setReference(e.target.value);
            changed();
          }}
        />
      </label>
      <label className="sm:col-span-2">
        {t("retail.retailSackPayments.evidenceOfPaymentAndReceipt")}
        <Input
          value={evidence}
          maxLength={1000}
          onChange={(e) => {
            setEvidence(e.target.value);
            changed();
          }}
        />
      </label>
    </>
  );
}
