import type { BrowserOperationRecord } from "@/lib/db";

export type Fields = Record<string, unknown>;

export function tr(en: string, fr: string, ar: string) {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang.slice(0, 2);
  return lang === "ar" ? ar : lang === "fr" ? fr : en;
}

function entryListKey(data: Fields) {
  return Array.isArray(data.entries)
    ? "entries"
    : Array.isArray(data.additionalCharges)
      ? "additionalCharges"
      : "items";
}

export function ReviewFields({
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

function entryLabels(): Record<string, string> {
  return {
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
}

function EntryFields({ data, edit }: { data: Fields; edit?: (next: Fields) => void }) {
  const labels = entryLabels();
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
