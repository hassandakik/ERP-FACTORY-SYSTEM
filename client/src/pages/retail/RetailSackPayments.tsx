import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction, promptText } from "@/components/ConfirmHost";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { type Account, type Payment, cents, type PaymentProps, usePayment } from "./useSackPayment";
export { type SackSettlement } from "./useSackPayment";
const accountKey = (a: Account) => a.type + ":" + a.id;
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
        <ErrorText role="alert" className="text-sm text-destructive">
          {post.error.message}
        </ErrorText>
      )}
    </section>
  );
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
    title: retailText("retail.reversalDate"),
    description: retailText("retail.enterTheAccountingDate"),
    label: retailText("retail.dateYyyyMmDd"),
  });
  if (!reversalDate || !reviewIsCurrent()) return;
  if (
    (await confirmAction({
      title: retailText("retail.reverseBothPaymentVouchers"),
      description: retailText("retail.reverseUsdForIn", {
        amount: p.amount,
        transferReference: p.transferReference,
        reversalDate,
      }),
      confirmText: retailText("retail.reverseBothVouchers"),
      details: [
        { label: retailText("retail.retailVoucher"), value: p.retailVoucherId },
        { label: retailText("retail.factoryVoucher"), value: p.factoryVoucherId },
      ],
      tone: "warning",
    })) &&
    reviewIsCurrent()
  )
    post.mutate({
      path: `factory-payment/${p.paymentId}/reverse`,
      body: {
        requestKey: attempt,
        reversalDate,
        reason: `Reverse paired sack payment #${p.paymentId}`,
        confirmRetailReversal: true,
        confirmFactoryReversal: true,
      },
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
        {accountPicker(t("retail.paidFromRetail"), data.paymentAccounts.retail, retail, setRetail, changed)}
        {accountPicker(t("retail.receivedByFactory"), data.paymentAccounts.factory, factory, setFactory, changed)}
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
      title: retailText("retail.confirmTheTransferIn"),
      description: retailText("retail.recordUsdPaidFrom", { total, name: r.name, name2: f.name, date }),
      confirmText: retailText("retail.postPairedPayment"),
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
