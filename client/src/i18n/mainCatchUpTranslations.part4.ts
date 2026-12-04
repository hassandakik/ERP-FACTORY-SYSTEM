import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

// Interface text that reached main on 2026-12-01 while the catch-up catalog was in review:
// Net Position and operating reconciliation, Retail stock receipts in Daybook, and their API messages.
export const mainCatchUpTranslationsPart4: readonly Phase3SharedUiEntry[] = [
  // Analytics: Net Position reconciliation
  { en: "Net Position Reconciliation", ar: "تسوية صافي المركز المالي", fr: "Rapprochement de la position nette" },
  {
    en: "Supplier opening difference is identified but has not been posted as an expense.",
    ar: "تم تحديد فرق الرصيد الافتتاحي للمورد لكنه لم يُرحَّل كمصروف.",
    fr: "L’écart d’ouverture fournisseur est identifié mais n’a pas été comptabilisé en charge.",
  },
  {
    en: "Net Position reconciliation unavailable. Refresh to retry.",
    ar: "تسوية صافي المركز المالي غير متاحة. حدّث الصفحة للمحاولة مجددًا.",
    fr: "Rapprochement de la position nette indisponible. Actualisez pour réessayer.",
  },
  {
    en: "This company uses a different inventory accounting basis. Use the balance sheet for Net Position.",
    ar: "تستخدم هذه الشركة أساسًا مختلفًا لمحاسبة المخزون. استخدم الميزانية العمومية لصافي المركز المالي.",
    fr: "Cette société utilise une autre base de comptabilisation des stocks. Utilisez le bilan pour la position nette.",
  },
  {
    en: "Unexplained or other movements remain. Do not book a balancing entry to force a match.",
    ar: "لا تزال هناك حركات غير مفسَّرة أو أخرى. لا تسجّل قيد موازنة لفرض التطابق.",
    fr: "Des mouvements inexpliqués ou autres subsistent. N’enregistrez pas d’écriture d’équilibrage pour forcer la concordance.",
  },
  {
    en: "Supplier Settlement Difference (posted)",
    ar: "فرق تسوية المورد (مُرحَّل)",
    fr: "Écart de règlement fournisseur (comptabilisé)",
  },
  { en: "Expense Report Basis Difference", ar: "فرق أساس تقرير المصروفات", fr: "Écart de base du rapport de charges" },
  { en: "Stock Mixing Adjustment", ar: "تعديل خلط المخزون", fr: "Ajustement de mélange de stock" },
  {
    en: "Supplier Settlement Difference (unposted)",
    ar: "فرق تسوية المورد (غير مُرحَّل)",
    fr: "Écart de règlement fournisseur (non comptabilisé)",
  },
  { en: "Inventory Cost-Basis Difference", ar: "فرق أساس تكلفة المخزون", fr: "Écart de base de coût des stocks" },
  { en: "Other Income / Returns", ar: "إيرادات أخرى / مرتجعات", fr: "Autres produits / retours" },
  { en: "Unexplained / Other Movements", ar: "حركات غير مفسَّرة / أخرى", fr: "Mouvements inexpliqués / autres" },
  {
    en: "Could not load Net Position",
    ar: "تعذّر تحميل صافي المركز المالي",
    fr: "Impossible de charger la position nette",
  },
  // Daybook: Retail supplier stock receipts
  { en: "Stock Receipt", ar: "استلام مخزون", fr: "Réception de stock" },
  { en: "Loading stock receipt…", ar: "جارٍ تحميل استلام المخزون…", fr: "Chargement de la réception de stock…" },
  {
    en: "Could not load the linked receipt. Refresh Daybook or try again.",
    ar: "تعذّر تحميل الاستلام المرتبط. حدّث دفتر اليومية أو حاول مجددًا.",
    fr: "Impossible de charger la réception liée. Actualisez le journal ou réessayez.",
  },
  { en: "Items received", ar: "الأصناف المستلمة", fr: "Articles reçus" },
  {
    en: "Photos are from the current product catalogue. Quantities and costs are from the original receipt.",
    ar: "الصور من كتالوج المنتجات الحالي. الكميات والتكاليف من الاستلام الأصلي.",
    fr: "Les photos proviennent du catalogue produits actuel. Les quantités et les coûts proviennent de la réception d’origine.",
  },
  {
    en: "Zero-value stock receipt. No financial posting or supplier balance change.",
    ar: "استلام مخزون بقيمة صفرية. لا يوجد ترحيل مالي ولا تغيير في رصيد المورد.",
    fr: "Réception de stock à valeur nulle. Aucune écriture comptable ni modification du solde fournisseur.",
  },
  {
    en: "Could not load supplier receipt",
    ar: "تعذّر تحميل استلام المورد",
    fr: "Impossible de charger la réception fournisseur",
  },
  {
    en: "Receipt posting has changed; refresh Daybook",
    ar: "تغيّر ترحيل الاستلام؛ حدّث دفتر اليومية",
    fr: "La comptabilisation de la réception a changé ; actualisez le journal",
  },
  {
    en: "Stock receipt is not a ledger voucher; use the source inventory workflow.",
    ar: "استلام المخزون ليس سندًا محاسبيًا؛ استخدم مسار عمل المخزون الأصلي.",
    fr: "Une réception de stock n’est pas une pièce comptable ; utilisez le flux d’inventaire d’origine.",
  },
  // Filters
  { en: "Report period", ar: "فترة التقرير", fr: "Période du rapport" },
  { en: "Transaction type", ar: "نوع المعاملة", fr: "Type de transaction" },
  // Net profit details: operating reconciliation
  {
    en: "Stock mixing is already included in inventory. This breakdown does not deduct it twice.",
    ar: "خلط المخزون مُدرج بالفعل في المخزون. لا يخصمه هذا التفصيل مرتين.",
    fr: "Le mélange de stock est déjà inclus dans les stocks. Cette ventilation ne le déduit pas deux fois.",
  },
  {
    en: "Supplier Settlement / Invoice Variance",
    ar: "تسوية المورد / فرق الفاتورة",
    fr: "Règlement fournisseur / écart de facture",
  },
  { en: "Operating Result", ar: "نتيجة التشغيل", fr: "Résultat d’exploitation" },
  {
    en: "Unexplained / Other Balance-Sheet Movements",
    ar: "حركات الميزانية العمومية غير المفسَّرة / الأخرى",
    fr: "Mouvements de bilan inexpliqués / autres",
  },
  // API messages
  {
    en: "ERP inventory cost-basis reconciliation unavailable",
    ar: "تسوية أساس تكلفة مخزون ERP غير متاحة",
    fr: "Rapprochement de la base de coût des stocks ERP indisponible",
  },
  {
    en: "ERP net position reconciliation source unavailable",
    ar: "مصدر تسوية صافي المركز المالي لـ ERP غير متاح",
    fr: "Source du rapprochement de la position nette ERP indisponible",
  },
  {
    en: "Stock mixing reconciliation source unavailable",
    ar: "مصدر تسوية خلط المخزون غير متاح",
    fr: "Source du rapprochement du mélange de stock indisponible",
  },
  {
    en: "Supplier purchase amount must be non-negative and fit the accounting ledger precision",
    ar: "يجب ألا يكون مبلغ شراء المورد سالبًا وأن يتوافق مع دقة دفتر الأستاذ المحاسبي",
    fr: "Le montant de l’achat fournisseur doit être positif ou nul et respecter la précision du grand livre",
  },
  // POS and Retail POS: labels named during the frontend coverage programme
  { en: "Close notification", ar: "إغلاق الإشعار", fr: "Fermer la notification" },
  { en: "Order summary", ar: "ملخص الطلبات", fr: "Résumé des commandes" },
  { en: "Total orders", ar: "إجمالي الطلبات", fr: "Total des commandes" },
  { en: "Refund from account", ar: "الاسترداد من الحساب", fr: "Rembourser depuis le compte" },
  {
    en: "Unpaid amounts are reversed on the original customer's ledger before any money is refunded.",
    ar: "تُعكس المبالغ غير المدفوعة في دفتر العميل الأصلي قبل استرداد أي أموال.",
    fr: "Les montants impayés sont contrepassés sur le compte du client d’origine avant tout remboursement.",
  },
  { en: "Payment method", ar: "طريقة الدفع", fr: "Mode de paiement" },
  { en: "Save price", ar: "حفظ السعر", fr: "Enregistrer le prix" },
  { en: "Cancel price edit", ar: "إلغاء تعديل السعر", fr: "Annuler la modification du prix" },
  { en: "Price list spreadsheet", ar: "جدول قائمة الأسعار", fr: "Feuille de calcul de la liste de prix" },
  { en: "Sales history date range", ar: "النطاق الزمني لسجل المبيعات", fr: "Période de l’historique des ventes" },
  { en: "Sales period", ar: "فترة المبيعات", fr: "Période de ventes" },
  { en: "Back to orders", ar: "العودة إلى الطلبات", fr: "Retour aux commandes" },
  { en: "Revision notes", ar: "ملاحظات التعديل", fr: "Notes de révision" },
  { en: "Add item by searching", ar: "إضافة صنف بالبحث", fr: "Ajouter un article par recherche" },
  { en: "Clear item search", ar: "مسح البحث عن الصنف", fr: "Effacer la recherche d’article" },
  {
    en: "Transfer orders could not be loaded (${response.status})",
    ar: "تعذر تحميل أوامر التحويل ({{0}})",
    fr: "Impossible de charger les ordres de transfert ({{0}})",
  },
  // Vouchers: journal form labels named during the frontend coverage programme
  {
    en: "Effective date (optional, used for ledger and accounts)",
    ar: "تاريخ السريان (اختياري، يُستخدم في دفتر الأستاذ والحسابات)",
    fr: "Date d'effet (facultative, utilisée pour le grand livre et les comptes)",
  },
  {
    en: "Record balanced debit and credit entries",
    ar: "سجّل قيود مدينة ودائنة متوازنة",
    fr: "Enregistrez des écritures de débit et de crédit équilibrées",
  },
  // Daybook: accessible names added with the Daybook coverage tests
  { en: "Edit voucher", ar: "تعديل القيد", fr: "Modifier la pièce" },
  { en: "Transfer notes", ar: "ملاحظات التحويل", fr: "Notes du transfert" },
  {
    en: "Search items at the source location",
    ar: "ابحث عن الأصناف في موقع المصدر",
    fr: "Rechercher des articles à l’emplacement source",
  },
  { en: "Reverse conversion", ar: "عكس التحويل", fr: "Annuler la conversion" },
  // Payroll: USD/ZMW salary entry and settlement, and advance reassignment (main, 2026-12-03)
  {
    en: "The approved rate changed or is unavailable. Regenerate this draft before paying.",
    ar: "تغيّر السعر المعتمد أو أنه غير متاح. أعد إنشاء هذه المسودة قبل الدفع.",
    fr: "Le taux approuvé a changé ou n’est pas disponible. Régénérez ce brouillon avant de payer.",
  },
  {
    en: "An approved USD/ZMW rate is required for this payroll date.",
    ar: "يلزم سعر USD/ZMW معتمد لتاريخ كشف الرواتب هذا.",
    fr: "Un taux USD/ZMW approuvé est requis pour cette date de paie.",
  },
  {
    en: "An approved exchange rate is required for the native salaries on this payment date.",
    ar: "يلزم سعر صرف معتمد للرواتب بالعملة المحلية في تاريخ الدفع هذا.",
    fr: "Un taux de change approuvé est requis pour les salaires en devise locale à cette date de paiement.",
  },
  {
    en: "Payment currency",
    ar: "عملة الدفع",
    fr: "Devise de paiement",
  },
  {
    en: "USD — US Dollar",
    ar: "USD — الدولار الأمريكي",
    fr: "USD — Dollar américain",
  },
  {
    en: "Monthly salary currency",
    ar: "عملة الراتب الشهري",
    fr: "Devise du salaire mensuel",
  },
  {
    en: "Approved rate unavailable.",
    ar: "السعر المعتمد غير متاح.",
    fr: "Taux approuvé indisponible.",
  },
  {
    en: "Pay amount (USD)",
    ar: "مبلغ الدفع (USD)",
    fr: "Montant à payer (USD)",
  },
  {
    en: "Change Advance Worker",
    ar: "تغيير عامل السلفة",
    fr: "Changer le travailleur de l’avance",
  },
  {
    en: "Correct Worker",
    ar: "العامل الصحيح",
    fr: "Travailleur correct",
  },
  {
    en: "Advance updated",
    ar: "تم تحديث السلفة",
    fr: "Avance mise à jour",
  },
  {
    en: "The advance is now assigned to the selected worker.",
    ar: "أصبحت السلفة الآن مخصصة للعامل المحدد.",
    fr: "L’avance est maintenant attribuée au travailleur sélectionné.",
  },
  {
    en: "Unable to change worker",
    ar: "تعذّر تغيير العامل",
    fr: "Impossible de changer de travailleur",
  },
  {
    en: "Change worker for this advance",
    ar: "تغيير العامل لهذه السلفة",
    fr: "Changer le travailleur de cette avance",
  },
  // Barcode lookup: restoring a deleted bale whose original row is missing (main, 2026-12-03)
  {
    en: "Enter verified cost",
    ar: "أدخل التكلفة المتحقق منها",
    fr: "Saisissez le coût vérifié",
  },
  {
    en: "The original row is missing. Enter only verified historical details. This reconstructs a deleted record, not an additional stock receipt.",
    ar: "السجل الأصلي مفقود. أدخل التفاصيل التاريخية المتحقق منها فقط. هذا يعيد بناء سجل محذوف، وليس استلام مخزون إضافيًا.",
    fr: "La ligne d’origine est introuvable. Saisissez uniquement des données historiques vérifiées. Cela reconstitue un enregistrement supprimé, pas une réception de stock supplémentaire.",
  },
  {
    en: "Original stock location",
    ar: "موقع المخزون الأصلي",
    fr: "Emplacement de stock d’origine",
  },
  {
    en: "Verified weight (kg)",
    ar: "الوزن المتحقق منه (كغ)",
    fr: "Poids vérifié (kg)",
  },
  {
    en: "Original total bale cost (company base currency)",
    ar: "التكلفة الإجمالية الأصلية للبالة (العملة الأساسية للشركة)",
    fr: "Coût total d’origine de la balle (devise de base de la société)",
  },
  {
    en: "Original stock entry date",
    ar: "تاريخ إدخال المخزون الأصلي",
    fr: "Date d’entrée en stock d’origine",
  },
  {
    en: "and update the customer's balance. Admin authorisation required.",
    ar: "وتحديث رصيد العميل. يلزم تفويض المسؤول.",
    fr: "et mettra à jour le solde du client. Autorisation administrateur requise.",
  },
  // Retail product editor: accessible names added with the Retail inventory coverage tests
  { en: "Remove location", ar: "إزالة الموقع", fr: "Retirer l’emplacement" },
  // Factory proformas: accessible names added with the proforma coverage tests
  { en: "Catalog", ar: "الكتالوج", fr: "Catalogue" },
  { en: "Send to Loading", ar: "إرسال إلى التحميل", fr: "Envoyer au chargement" },
  // Factory Waste Dispatch: header for the bale selection column
  { en: "Select", ar: "تحديد", fr: "Sélectionner" },
  // Factory Customer Loading: accessible names of the free-stock filters
  { en: "Zero stock", ar: "المخزون الصفري", fr: "Stock nul" },
  { en: "Negative stock", ar: "المخزون السالب", fr: "Stock négatif" },
];
