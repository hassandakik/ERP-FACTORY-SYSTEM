import { liveQuery } from "dexie";
import { useCallback, useLayoutEffect, useState } from "react";
import { assertBrowserTransactionInput } from "@shared/browserTransactionInput";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api/endpoints";
import type { BrowserOperationRecord } from "@/lib/db";
import {
  browserOperationEditable,
  editBrowserOperation,
  getBrowserOperation,
  isLegacyBrowserOperation,
  openBrowserOperation,
  type BrowserActor,
} from "@/lib/offline/browserOutbox";
import { sameBrowserOperation } from "@/lib/offline/browserOperationStore";
import { prepareBrowserWrite, verifiedBrowserActor } from "@/lib/offline/browserTransactionScope";
import { getOfflineReadGrant, isVerifiedOfflineReadVaultUnlocked } from "@/lib/offline/offlineReadCache";
import { isSameOfflineReadActor, isUnlockableVaultGrant } from "@/lib/offline/offlineReadScopeChecks";
import { queryClient } from "@/lib/queryClient";
import { offlineError } from "@/lib/offline/offlineError";

type Fields = Record<string, unknown>;
type Props = {
  actor: BrowserActor;
  record: BrowserOperationRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
};

function tr(en: string, fr: string, ar: string) {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang.slice(0, 2);
  return lang === "ar" ? ar : lang === "fr" ? fr : en;
}

export function OfflineTransactionDetails(props: Props) {
  const { actor, record } = props;
  if (!isSameOfflineReadActor(record, actor) || record.state === "discarded" || isLegacyBrowserOperation(record)) {
    return null;
  }
  // Remount on any change of owner or revision, even during a pending decrypt.
  const key = JSON.stringify([actor.companyId, actor.userId, record.id, record.iv, record.updatedAt, record.state]);
  return <ReviewButton key={key} {...props} />;
}

function ReviewButton(props: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={props.busy && !open}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="offline-review"
      >
        {open ? tr("Close details", "Fermer", "إغلاق التفاصيل") : tr("Review", "Vérifier", "مراجعة")}
      </Button>
      {open && <Review {...props} close={close} />}
    </div>
  );
}

function entryListKey(data: Fields) {
  return Array.isArray(data.entries)
    ? "entries"
    : Array.isArray(data.additionalCharges)
      ? "additionalCharges"
      : "items";
}

type ReviewState = { data: Fields; check: () => void; changed: boolean };

function endsReviewSession(event: StorageEvent) {
  return (
    !event.key ||
    ["erp_offline_logout_broadcast", "erp:permissions-revalidate", "selectedCompanyId"].includes(event.key)
  );
}

function unlockToReviewMessage() {
  return tr(
    "Unlock this company and check access to review this entry.",
    "Déverrouillez cette société et vérifiez vos droits.",
    "افتح بيانات هذه الشركة وتحقق من صلاحياتك."
  );
}

/** Decrypts the entry once and closes the review on any change of owner, scope or revision. */
function useReviewSession(owner: BrowserActor, expected: BrowserOperationRecord, close: () => void) {
  const [review, setReview] = useState<ReviewState | null>(null);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    let active = true;
    let guard: (() => void) | undefined;
    const hide = () => {
      if (active) close();
      active = false;
    };
    const check = () => {
      const user = queryClient.getQueryData([API.auth.me.path]);
      if (
        !active ||
        document.hidden ||
        !isSameOfflineReadActor(verifiedBrowserActor(user), owner) ||
        !isVerifiedOfflineReadVaultUnlocked(owner)
      )
        throw offlineError("OFFLINE_SCOPE_MISMATCH");
      guard?.();
    };
    const verify = () => {
      if (active && guard) {
        try {
          check();
        } catch {
          hide();
        }
      }
    };
    const storage = (event: StorageEvent) => {
      if (endsReviewSession(event)) hide();
    };
    const events = ["erp:offline-vault-state-changed", "erp:offline-cold-start-changed", "pagehide"];
    for (const event of events) window.addEventListener(event, hide);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", hide);
    const timer = window.setInterval(verify, 500);
    const unsubscribe = queryClient.getQueryCache().subscribe(verify);
    const observe = () => Promise.all([getBrowserOperation(owner, expected.id), getOfflineReadGrant(owner)]);
    const subscription = liveQuery(observe).subscribe({
      next: ([row, grant]) => {
        if (active && (!row || !sameBrowserOperation(row, expected) || !isUnlockableVaultGrant(grant))) hide();
      },
      error: hide,
    });
    void (async () => {
      try {
        check();
        const data = await openBrowserOperation(owner, expected, { forDelivery: true });
        check();
        guard = await prepareBrowserWrite(owner, expected.kind, data);
        const current = await getBrowserOperation(owner, expected.id);
        check();
        if (!current || !sameBrowserOperation(current, expected)) return hide();
        setReview({ data, check, changed: false });
      } catch {
        if (active) setError(unlockToReviewMessage());
      }
    })();
    return () => {
      active = false;
      window.clearInterval(timer);
      for (const event of events) window.removeEventListener(event, hide);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("storage", storage);
      unsubscribe();
      subscription.unsubscribe();
    };
  }, [owner, expected, close]);
  return { review, setReview, error, setError };
}

function Review({ actor, record, busy, act, close }: Props & { close: () => void }) {
  const [expected] = useState(() => ({ ...record }));
  const [owner] = useState(() => ({ ...actor }));
  useLayoutEffect(() => {
    if (!sameBrowserOperation(record, expected)) close();
  }, [record, expected, close]);
  const { review, setReview, error, setError } = useReviewSession(owner, expected, close);

  if (!review)
    return (
      <p role="status" className="text-xs">
        {error || "…"}
      </p>
    );
  const { data, check } = review;
  const editable = browserOperationEditable(expected);
  const change = (next: Fields) => {
    try {
      check();
    } catch {
      close();
      return;
    }
    setError("");
    setReview({ data: next, check, changed: true });
  };
  const save = async () => {
    if (busy || !editable || !review.changed) return;
    try {
      check();
      assertBrowserTransactionInput(expected.kind, data, owner.companyId);
      await act(async () => {
        check();
        const guard = await prepareBrowserWrite(owner, expected.kind, data);
        await editBrowserOperation(
          owner,
          expected.id,
          data,
          () => {
            check();
            guard();
          },
          expected
        );
        close();
        window.dispatchEvent(new Event("erp:browser-sync-changed"));
      });
    } catch (cause) {
      if (cause instanceof Error && cause.message === "OFFLINE_BROWSER_INPUT_INVALID") {
        setError(
          tr(
            "Check the values and decimal places.",
            "Vérifiez les valeurs et les décimales.",
            "تحقق من القيم والمنازل العشرية."
          )
        );
      } else {
        setReview(null);
        setError(
          tr(
            "Changes were not confirmed. Reopen the entry.",
            "Vérifiez à nouveau cette opération.",
            "لم يتم تأكيد التعديلات. افتح العملية مجدداً."
          )
        );
      }
    }
  };
  return (
    <div className="space-y-2 rounded-md border p-2 text-xs" data-testid="offline-review-details">
      <ReviewFields data={data} kind={expected.kind} editable={editable} busy={busy} change={change} />
      {error && <p role="alert">{error}</p>}
      {editable && (
        <Button
          type="button"
          size="sm"
          disabled={busy || !review.changed}
          onClick={() => void save()}
          data-testid="offline-review-save"
        >
          {tr("Save for sync", "Enregistrer pour synchroniser", "حفظ للمزامنة")}
        </Button>
      )}
    </div>
  );
}

function ReviewFields({
  data,
  kind,
  editable,
  busy,
  change,
}: {
  data: Fields;
  kind: BrowserOperationRecord["kind"];
  editable: boolean;
  busy: boolean;
  change: (next: Fields) => void;
}) {
  const list = entryListKey(data);
  const lines = Array.isArray(data[list]) ? (data[list] as Fields[]) : [];
  const note = kind === "pos.sale.v1" || kind === "stock.transfer.v1" || list === "entries";
  return (
    <fieldset disabled={busy} className="min-w-0 max-h-72 space-y-2 overflow-auto">
      <EntryFields data={data} edit={editable ? change : undefined} />
      {lines.map((line, index) => (
        <fieldset key={index} className="min-w-0 border-t pt-1">
          <legend>#{index + 1}</legend>
          <EntryFields
            data={line}
            edit={
              editable
                ? (item) =>
                    change({
                      ...data,
                      [list]: lines.map((row, i) => (i === index ? item : row)),
                    })
                : undefined
            }
          />
        </fieldset>
      ))}
      {note && (
        <label className="block">
          {tr("Notes", "Notes", "ملاحظات")}
          <textarea
            className="block w-full rounded border bg-background p-1"
            autoComplete="off"
            readOnly={!editable}
            value={String(data.notes ?? "")}
            maxLength={kind === "pos.sale.v1" ? 500 : 2000}
            onChange={(event) => change({ ...data, notes: event.target.value })}
          />
        </label>
      )}
    </fieldset>
  );
}

function EntryFields({ data, edit }: { data: Fields; edit?: (next: Fields) => void }) {
  const labels: Record<string, string> = {
    contractId: tr("Lease #", "Bail nº", "رقم العقد"),
    unitId: tr("Rental unit #", "Local nº", "رقم الوحدة"),
    cashAccountId: tr("Cash account #", "Caisse nº", "رقم الصندوق"),
    paymentDate: tr("Payment date", "Date du paiement", "تاريخ الدفع"),
    legalName: tr("Legal name", "Raison sociale", "الاسم القانوني"),
    phone: tr("Phone", "Téléphone", "الهاتف"),
    email: tr("Email", "Courriel", "البريد الإلكتروني"),
    address: tr("Address", "Adresse", "العنوان"),
    taxId: tr("Tax ID", "Identifiant fiscal", "الرقم الضريبي"),
    paymentTerms: tr("Payment terms", "Conditions de paiement", "شروط الدفع"),
    paymentTermsDays: tr("Payment term (days)", "Délai de paiement (jours)", "مهلة الدفع بالأيام"),
    openingBalance: tr("Opening balance", "Solde initial", "الرصيد الافتتاحي"),
    openingBalanceSide: tr("Opening side", "Sens du solde", "جهة الرصيد"),
    active: tr("Active", "Actif", "نشط"),
    statementNote: tr("Statement note", "Note du relevé", "ملاحظة الكشف"),
    scanType: tr("Scan type", "Type de scan", "نوع المسح"),
    referenceNumber: tr("Reference", "Référence", "المرجع"),
    baleId: tr("Bale #", "Balle nº", "رقم البالة"),
    batchId: tr("Dispatch batch #", "Lot nº", "رقم الشحنة"),
    rideId: tr("Truck ride #", "Trajet nº", "رقم الرحلة"),
    businessDate: tr("Date", "Date", "التاريخ"),
    containerId: tr("Container #", "Conteneur nº", "رقم الحاوية"),
    offloadDate: tr("Offload date", "Date de déchargement", "تاريخ التفريغ"),
    duties: tr("Duties", "Droits de douane", "الجمارك"),
    dutiesAccountId: tr("Duties account #", "Compte douane nº", "حساب الجمارك"),
    transportFees: tr("Transport fees", "Frais de transport", "أجور النقل"),
    transportAccountId: tr("Transport account #", "Compte transport nº", "حساب النقل"),
    ledgerAccountId: tr("Ledger account #", "Compte général nº", "رقم الحساب"),
    description: tr("Description", "Description", "الوصف"),
    voucherType: tr("Type", "Type", "النوع"),
    type: tr("Adjustment", "Ajustement", "التسوية"),
    voucherDate: tr("Date", "Date", "التاريخ"),
    transferDate: tr("Transfer date", "Date du transfert", "تاريخ النقل"),
    effectiveDate: tr("Effective date", "Date d’effet", "تاريخ السريان"),
    paymentAccountType: tr("Method", "Mode", "الطريقة"),
    paymentMethod: tr("Method", "Mode", "الطريقة"),
    isCreditSale: tr("Credit sale", "Vente à crédit", "بيع آجل"),
    optional: tr("Optional", "Facultatif", "اختياري"),
    allowNegativeInventory: tr("Allow negative stock", "Stock négatif autorisé", "السماح بالمخزون السالب"),
    paymentAccountName: tr("Account", "Compte", "الحساب"),
    paymentAccountId: tr("Account #", "Compte nº", "رقم الحساب"),
    accountType: tr("Type", "Type", "النوع"),
    accountId: tr("Account #", "Compte nº", "رقم الحساب"),
    accountName: tr("Account", "Compte", "الحساب"),
    currency: tr("Currency", "Devise", "العملة"),
    exchangeRate: tr("Exchange rate", "Taux de change", "سعر الصرف"),
    locationId: tr("Location #", "Site nº", "رقم الموقع"),
    sourceLocationId: tr("From #", "Départ nº", "من موقع"),
    destinationLocationId: tr("To #", "Arrivée nº", "إلى موقع"),
    stockItemId: tr("Item #", "Article nº", "رقم الصنف"),
    stockItemName: tr("Item", "Article", "الصنف"),
    stockItemCode: tr("Code", "Code", "الرمز"),
    code: tr("Code", "Code", "الرمز"),
    name: tr("Name", "Nom", "الاسم"),
    uom: tr("Unit", "Unité", "الوحدة"),
    categoryId: tr("Category #", "Catégorie nº", "رقم الفئة"),
    gradeId: tr("Grade #", "Qualité nº", "رقم الدرجة"),
    stockGroupId: tr("Group #", "Groupe nº", "رقم المجموعة"),
    quantity: tr("Quantity", "Quantité", "الكمية"),
    rate: tr("Unit price", "Prix unitaire", "سعر الوحدة"),
    amount: tr("Amount", "Montant", "المبلغ"),
    originalCurrencyRate: tr("Original price", "Prix initial", "السعر الأصلي"),
    openingQty: tr("Opening quantity", "Quantité initiale", "الكمية الافتتاحية"),
    openingRate: tr("Opening rate", "Prix initial", "السعر الافتتاحي"),
    openingValue: tr("Opening value", "Valeur initiale", "القيمة الافتتاحية"),
    sellingPrice: tr("Selling price", "Prix de vente", "سعر البيع"),
    reorderLevel: tr("Reorder level", "Seuil de commande", "حد إعادة الطلب"),
  };
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2">
      {Object.entries(labels).map(([key, label]) => {
        const value = data[key];
        if (value == null) return null;
        const number =
          ["quantity", "amount", "sellingPrice", "reorderLevel"].includes(key) ||
          (key === "rate" && data.originalCurrencyRate == null);
        const display =
          value === true ? tr("Yes", "Oui", "نعم") : value === false ? tr("No", "Non", "لا") : String(value);
        if (!edit || !number)
          return (
            <div key={key} className="break-words">
              <span className="block text-muted-foreground">{label}</span>
              {display}
            </div>
          );
        return (
          <label key={key}>
            {label}
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              autoComplete="off"
              maxLength={32}
              className="block w-full rounded border bg-background p-1"
              value={String(value)}
              onChange={(event) => edit({ ...data, [key]: event.target.value })}
            />
          </label>
        );
      })}
    </div>
  );
}
