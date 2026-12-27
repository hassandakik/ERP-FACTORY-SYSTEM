import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackSettlementMessages: readonly Phase3SharedUiEntry[] = [
  {
    en: "Reverse paired sack payment:",
    ar: "عكس دفعة الكيس المقابلة:",
    fr: "Contrepasser le paiement jumelé du sac :",
  },
  {
    en: "Cash movement date must be in an open period and cannot be in the future",
    ar: "يجب أن يقع تاريخ الحركة النقدية في فترة مفتوحة وألا يكون في المستقبل",
    fr: "La date du mouvement de trésorerie doit appartenir à une période ouverte et ne peut pas être future",
  },
  {
    en: "Unexpected paired payment voucher replay",
    ar: "تكرّر سند الدفع المقابل على نحو غير متوقع",
    fr: "Répétition inattendue de la pièce de paiement jumelée",
  },
  {
    en: "Original paired cash journal or reversal is inconsistent",
    ar: "القيد النقدي المقابل الأصلي أو قيد عكسه غير متطابق",
    fr: "L’écriture de trésorerie jumelée initiale ou sa contrepassation est incohérente",
  },
  {
    en: "Paired settlement voucher lines disagree with the actual transfer",
    ar: "تختلف بنود سند التسوية المقابلة عن التحويل الفعلي",
    fr: "Les lignes de règlement jumelé diffèrent du transfert réel",
  },
  {
    en: "Unexpected paired payment reversal replay",
    ar: "تكرّر عكس الدفعة المقابلة على نحو غير متوقع",
    fr: "Répétition inattendue de la contrepassation du paiement jumelé",
  },
  {
    en: "Paired sack payments are disabled",
    ar: "الدفعات المقابلة للأكياس معطّلة",
    fr: "Les paiements jumelés de sacs sont désactivés",
  },
  {
    en: "Allocate existing party payments/opening balances before recording additional cash",
    ar: "وزّع دفعات الطرف وأرصدته الافتتاحية القائمة قبل تسجيل حركة نقدية إضافية",
    fr: "Affectez les paiements et soldes d’ouverture existants du tiers avant d’enregistrer un nouveau mouvement de trésorerie",
  },
  {
    en: "Payment cannot precede its confirmed receipt",
    ar: "لا يجوز أن يسبق الدفع الاستلام المؤكّد",
    fr: "Le paiement ne peut pas précéder la réception confirmée",
  },
  {
    en: "Choose a valid company cash or bank account",
    ar: "اختر حساب نقدية أو حساباً مصرفياً صالحاً للشركة",
    fr: "Choisissez un compte de caisse ou de banque valide de la société",
  },
  {
    en: "Transfer reference already recorded for this company pair",
    ar: "سبق تسجيل مرجع التحويل لهاتين الشركتين",
    fr: "Cette référence de transfert est déjà enregistrée pour ces deux sociétés",
  },
  {
    en: "Original Factory receivable account or posting date does not reconcile",
    ar: "لا يتطابق حساب ذمم المصنع الأصلي أو تاريخ القيد",
    fr: "Le compte client usine initial ou la date de comptabilisation ne concorde pas",
  },
  { en: "Original payment is missing", ar: "الدفعة الأصلية مفقودة", fr: "Le paiement initial est manquant" },
  {
    en: "Payment request key conflicts with existing evidence",
    ar: "يتعارض مفتاح طلب الدفع مع المستندات القائمة",
    fr: "La clé de demande de paiement est incompatible avec les justificatifs existants",
  },
  {
    en: "Payment not found on this dispatch",
    ar: "لم يُعثر على الدفعة لهذه الشحنة",
    fr: "Paiement introuvable pour cette expédition",
  },
  {
    en: "Reversal request key conflicts with existing evidence",
    ar: "يتعارض مفتاح طلب العكس مع المستندات القائمة",
    fr: "La clé de demande de contrepassation est incompatible avec les justificatifs existants",
  },
  {
    en: "Payment already reversed or reversal predates actual payment",
    ar: "سبق عكس الدفعة أو أن تاريخ العكس يسبق تاريخ الدفع الفعلي",
    fr: "Le paiement a déjà été contrepassé ou la date de contrepassation précède le paiement réel",
  },
  {
    en: "Factory and Retail cash events do not match",
    ar: "لا تتطابق الحركات النقدية بين المصنع والتجزئة",
    fr: "Les mouvements de trésorerie usine et vente au détail ne correspondent pas",
  },
  {
    en: "Reciprocal settlement evidence does not reconcile",
    ar: "لا تتطابق مستندات التسوية المتقابلة",
    fr: "Les justificatifs de règlement réciproques ne concordent pas",
  },
  {
    en: "Duplicate or invalid paired cash reversal evidence",
    ar: "مستند عكس الحركة النقدية المقابلة مكرّر أو غير صالح",
    fr: "Justificatif de contrepassation de trésorerie jumelée en double ou non valide",
  },
  {
    en: "Unmatched paired cash reversal",
    ar: "عكس حركة نقدية بلا قيد مقابل",
    fr: "Contrepassation de trésorerie jumelée sans correspondance",
  },
  {
    en: "Invalid payment request or reversal date",
    ar: "طلب الدفع أو تاريخ العكس غير صالح",
    fr: "Demande de paiement ou date de contrepassation non valide",
  },
  {
    en: "Reverse submitted sack #${sackId}: ${reason}",
    ar: "عكس الكيس المعتمد رقم {{0}}: {{1}}",
    fr: "Contrepasser le sac validé nº {{0}} : {{1}}",
  },
  {
    en: "Reverse supplier sack ${meta.sackReference}: ${input.reason}",
    ar: "عكس كيس المورد {{0}}: {{1}}",
    fr: "Contrepasser le sac fournisseur {{0}} : {{1}}",
  },
  {
    en: "Unexpected submission reversal replay",
    ar: "تكرّر عكس الاعتماد على نحو غير متوقع",
    fr: "Répétition inattendue de la contrepassation de validation",
  },
  {
    en: "Receipt not found for this reversal",
    ar: "لم يُعثر على سند الاستلام الخاص بهذا العكس",
    fr: "Réception introuvable pour cette contrepassation",
  },
  {
    en: "Factory receipt does not match verified trip evidence",
    ar: "لا يتطابق استلام المصنع مع مستندات الرحلة المتحقَّق منها",
    fr: "La réception usine ne correspond pas aux justificatifs de trajet vérifiés",
  },
  {
    en: "Confirm removal of all submitted sack stock",
    ar: "أكّد إزالة كامل مخزون الكيس المعتمد",
    fr: "Confirmez le retrait de tout le stock du sac validé",
  },
  {
    en: "Draft has no booked Factory liability",
    ar: "لا يوجد في المسودة مستحق مسجّل للمصنع",
    fr: "Le brouillon ne comporte aucune dette comptabilisée envers l’usine",
  },
  {
    en: "Sack changed; reload before reversing",
    ar: "تغيّر الكيس. أعد تحميله قبل العكس",
    fr: "Le sac a changé. Rechargez-le avant la contrepassation",
  },
  {
    en: "Original supplier and location must be active",
    ar: "يجب أن يكون المورد والموقع الأصليان نشطين",
    fr: "Le fournisseur et le site d’origine doivent être actifs",
  },
  {
    en: "Supplier opening balance requires reconciliation before sack reversal",
    ar: "طابق رصيد المورد الافتتاحي قبل عكس قيد الكيس",
    fr: "Rapprochez le solde d’ouverture du fournisseur avant de contrepasser le sac",
  },
  {
    en: "Factory-linked receipts require coordinated reversal",
    ar: "تتطلب سندات الاستلام المرتبطة بالمصنع عكساً منسّقاً",
    fr: "Les réceptions liées à l’usine exigent une contrepassation coordonnée",
  },
  {
    en: "Current accounting period is closed",
    ar: "الفترة المحاسبية الحالية مقفلة",
    fr: "La période comptable actuelle est clôturée",
  },
  {
    en: "Reversal cannot precede the original receipt",
    ar: "لا يجوز أن يسبق العكس تاريخ الاستلام الأصلي",
    fr: "La contrepassation ne peut pas précéder la réception initiale",
  },
  {
    en: "Invalid settlement voucher identity",
    ar: "معرّف سند التسوية غير صالح",
    fr: "Identifiant de pièce de règlement non valide",
  },
  {
    en: "Supplier settlement requires reconciliation before sack reversal",
    ar: "طابق تسوية المورد قبل عكس قيد الكيس",
    fr: "Rapprochez le règlement fournisseur avant de contrepasser le sac",
  },
  {
    en: "Original supplier sack voucher is missing or already reversed",
    ar: "سند كيس المورد الأصلي مفقود أو معكوس بالفعل",
    fr: "La pièce initiale du sac fournisseur est manquante ou déjà contrepassée",
  },
  {
    en: "Original pending asset and supplier credit no longer reconcile",
    ar: "لم يعد الأصل المعلّق الأصلي والمبلغ الدائن للمورد متطابقين",
    fr: "L’actif en attente et le crédit fournisseur initiaux ne concordent plus",
  },
  {
    en: "Unexpected sack reversal replay",
    ar: "تكرّر عكس قيد الكيس على نحو غير متوقع",
    fr: "Répétition inattendue de la contrepassation du sac",
  },
  {
    en: "Pending sack payable evidence is missing",
    ar: "مستند مستحق الكيس المعلّق مفقود",
    fr: "Le justificatif de la dette du sac en attente est manquant",
  },
  {
    en: "The original Factory posting revision changed",
    ar: "تغيّرت نسخة قيد المصنع الأصلي",
    fr: "La version de l’écriture usine initiale a changé",
  },
  {
    en: "Retail receipts and the Factory trip do not reconcile",
    ar: "لا تتطابق سندات استلام التجزئة مع رحلة المصنع",
    fr: "Les réceptions de vente au détail ne concordent pas avec le trajet usine",
  },
  {
    en: "Financial sack reversals are disabled",
    ar: "عكس القيود المالية للأكياس معطّل",
    fr: "Les contrepassations financières de sacs sont désactivées",
  },
  {
    en: "Correction request conflicts with an earlier request",
    ar: "يتعارض طلب التصحيح مع طلب سابق",
    fr: "La demande de correction est incompatible avec une demande antérieure",
  },
  {
    en: "Trip changed. Review its receipts and stock again.",
    ar: "تغيّرت الرحلة. راجع سندات الاستلام والمخزون مجدداً.",
    fr: "Le trajet a changé. Vérifiez de nouveau ses réceptions et son stock.",
  },
  {
    en: "Adopt this recorded invoice before reversing the trip",
    ar: "اعتمد القيد القائم لهذه الفاتورة قبل عكس الرحلة",
    fr: "Reprenez cette facture enregistrée avant de contrepasser le trajet",
  },
  {
    en: "Source claim changed during trip correction",
    ar: "تغيّر الارتباط بالمصدر أثناء تصحيح الرحلة",
    fr: "Le rattachement à la source a changé pendant la correction du trajet",
  },
  {
    en: "Voucher does not belong to its posting company",
    ar: "لا يتبع السند للشركة التي رحّلته",
    fr: "La pièce n’appartient pas à la société qui l’a comptabilisée",
  },
  {
    en: "Allocate pending sack ${meta.sackReference} to retail stock",
    ar: "تخصيص الكيس المعلّق {{0}} لمخزون التجزئة",
    fr: "Affecter le sac en attente {{0}} au stock de vente au détail",
  },
  { en: "Invalid sack version", ar: "نسخة الكيس غير صالحة", fr: "Version du sac non valide" },
  {
    en: "Review the exact sack allocation before submitting",
    ar: "راجع التوزيع الدقيق للكيس قبل الاعتماد",
    fr: "Vérifiez la répartition exacte du sac avant de valider",
  },
  {
    en: "Sack contents changed; reload before submitting",
    ar: "تغيّرت محتويات الكيس. أعد تحميلها قبل الاعتماد",
    fr: "Le contenu du sac a changé. Rechargez-le avant de valider",
  },
  {
    en: "Sack allocation changed; review it again",
    ar: "تغيّر توزيع الكيس. راجعه مجدداً",
    fr: "La répartition du sac a changé. Vérifiez-la à nouveau",
  },
  {
    en: "Submission date is in a closed accounting period",
    ar: "يقع تاريخ الاعتماد ضمن فترة محاسبية مقفلة",
    fr: "La date de validation se situe dans une période comptable clôturée",
  },
  {
    en: "Submission cannot precede the sack receipt",
    ar: "لا يجوز أن يسبق الاعتماد استلام الكيس",
    fr: "La validation ne peut pas précéder la réception du sac",
  },
  {
    en: "Missing confirmed supplier payable evidence",
    ar: "مستند مستحق المورد المؤكد مفقود",
    fr: "Le justificatif de dette fournisseur confirmée est manquant",
  },
  { en: "Incomplete sack allocation", ar: "توزيع الكيس غير مكتمل", fr: "Répartition du sac incomplète" },
  {
    en: "Sack catalog allocation mismatch",
    ar: "لا يتطابق توزيع أصناف الكيس مع الكتالوج",
    fr: "La répartition du catalogue du sac ne concorde pas",
  },
  {
    en: "Pending and receiving accounts must differ",
    ar: "يجب أن يختلف حساب المخزون المعلّق عن حساب الاستلام",
    fr: "Les comptes d’attente et de réception doivent être différents",
  },
  {
    en: "Sack reclassification voucher missing",
    ar: "سند إعادة تصنيف الكيس مفقود",
    fr: "La pièce de reclassement du sac est manquante",
  },
  { en: "Invalid sack photo reference", ar: "مرجع صورة الكيس غير صالح", fr: "Référence de photo du sac non valide" },
  {
    en: "Sack photo is missing, unsafe or outside this company",
    ar: "صورة الكيس مفقودة أو غير آمنة أو لا تتبع لهذه الشركة",
    fr: "La photo du sac est manquante, non sûre ou extérieure à cette société",
  },
  {
    en: 'Sack row ${first.rowNumber}: ${first.messages.join("; ")}. Edit the existing item quantity if it is the same variant.',
    ar: "البند {{0}} من الكيس: {{1}}. إذا كان من نفس المتغيّر، فعدّل كمية الصنف القائم.",
    fr: "Ligne {{0}} du sac : {{1}}. S’il s’agit de la même variante, modifiez la quantité de l’article existant.",
  },
  {
    en: "Prior Retail invoice reversal evidence is inconsistent",
    ar: "مستند عكس فاتورة التجزئة السابقة غير متطابق",
    fr: "Le justificatif de contrepassation d’une facture de vente au détail antérieure est incohérent",
  },
  {
    en: "Prior corrected invoice contains a payment without its exact cash reversal",
    ar: "تتضمن فاتورة مصححة سابقة دفعة بلا عكس نقدي مطابق",
    fr: "Une facture corrigée antérieure comporte un paiement sans contrepassation de trésorerie correspondante",
  },
  {
    en: "Prior Factory correcting voucher does not match its original dispatch posting",
    ar: "لا يطابق سند تصحيح المصنع السابق قيد الشحنة الأصلي",
    fr: "La pièce corrective usine antérieure ne correspond pas à l’écriture initiale de l’expédition",
  },
  {
    en: "Prior correction company does not match its invoice",
    ar: "لا تتطابق شركة التصحيح السابق مع شركة الفاتورة",
    fr: "La société de la correction antérieure ne correspond pas à celle de la facture",
  },
];
