import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackReceiptMessages: readonly Phase3SharedUiEntry[] = [
  {
    en: "Sack base cost cannot be allocated",
    ar: "تعذّر توزيع تكلفة الكيس الأساسية",
    fr: "Impossible de répartir le coût de base du sac",
  },
  { en: "Spreadsheet digest required", ar: "بصمة ملف جدول البيانات مطلوبة", fr: "L’empreinte du tableur est requise" },
  {
    en: "Manual entry requires one line",
    ar: "يتطلب الإدخال اليدوي سطراً واحداً",
    fr: "La saisie manuelle exige une seule ligne",
  },
  {
    en: "Active Retail company required",
    ar: "يجب اختيار شركة تجزئة نشطة",
    fr: "Une société de vente au détail active est requise",
  },
  { en: "Sack not found", ar: "لم يُعثر على الكيس", fr: "Sac introuvable" },
  {
    en: "Request already used for a different sack contents change",
    ar: "استُخدم الطلب لتعديل آخر في محتويات الكيس",
    fr: "Cette demande a déjà servi à une autre modification du contenu du sac",
  },
  {
    en: "Sack status does not match receipt",
    ar: "حالة الكيس لا تطابق سند الاستلام",
    fr: "L’état du sac ne correspond pas à la réception",
  },
  {
    en: "Sack contents changed; reload before editing",
    ar: "تغيّرت محتويات الكيس. أعد تحميلها قبل التعديل",
    fr: "Le contenu du sac a changé. Rechargez-le avant de le modifier",
  },
  {
    en: "Receiving location is no longer active",
    ar: "لم يعد موقع الاستلام نشطاً",
    fr: "Le site de réception n’est plus actif",
  },
  {
    en: "This spreadsheet was already imported into this sack",
    ar: "سبق استيراد جدول البيانات لهذا الكيس",
    fr: "Ce tableur a déjà été importé dans ce sac",
  },
  { en: "Pending sack ${meta.sackReference}", ar: "الكيس المعلّق {{0}}", fr: "Sac en attente {{0}}" },
  {
    en: "Sack already confirmed; reload the current receipt",
    ar: "سبق تأكيد الكيس. أعد تحميل سند الاستلام الحالي",
    fr: "Le sac est déjà confirmé. Rechargez la réception en cours",
  },
  {
    en: "Sack intake changed; reload before confirming",
    ar: "تغيّر سجل استلام الكيس. أعد تحميله قبل التأكيد",
    fr: "La réception du sac a changé. Rechargez-la avant de confirmer",
  },
  {
    en: "Only a source-bound Factory invoice can be booked or adopted",
    ar: "لا يمكن قيد الفاتورة أو اعتماد قيدها القائم إلا إذا كانت فاتورة مصنع مرتبطة بمصدرها",
    fr: "Seule une facture usine liée à sa source peut être comptabilisée ou reprise",
  },
  {
    en: "This invoice is already booked; adopt its original payable when receiving the sack",
    ar: "سبق قيد الفاتورة. اعتمد المستحق الأصلي عند استلام الكيس",
    fr: "Cette facture est déjà comptabilisée. Reprenez sa dette initiale lors de la réception du sac",
  },
  {
    en: "Draft posting metadata is inconsistent",
    ar: "بيانات قيد المسودة غير متطابقة",
    fr: "Les données de comptabilisation du brouillon sont incohérentes",
  },
  {
    en: "Existing source posting found; review the original voucher before adopting it",
    ar: "يوجد قيد للمصدر. راجع السند الأصلي قبل اعتماده",
    fr: "Une écriture source existe déjà. Vérifiez la pièce d’origine avant de la reprendre",
  },
  {
    en: "Selected payable is not the original engine posting for this Factory intake",
    ar: "المستحق المحدد لا يطابق القيد الأصلي الذي أنشأه النظام لاستلام المصنع",
    fr: "La dette sélectionnée n’est pas l’écriture initiale générée pour cette réception usine",
  },
  {
    en: "Active USD Retail company required",
    ar: "يجب اختيار شركة تجزئة نشطة عملتها الدولار الأمريكي",
    fr: "Une société de vente au détail active en USD est requise",
  },
  {
    en: "Supplier and receiving location must be active",
    ar: "يجب أن يكون المورد وموقع الاستلام نشطين",
    fr: "Le fournisseur et le site de réception doivent être actifs",
  },
  { en: "Missing Factory reservation", ar: "حجز المصنع مفقود", fr: "Réservation usine manquante" },
  {
    en: "Factory sack currency and rate must match the posted USD source",
    ar: "يجب أن تتطابق عملة كيس المصنع وسعر الصرف مع المصدر المقيّد بالدولار الأمريكي",
    fr: "La devise et le taux du sac usine doivent correspondre à la source comptabilisée en USD",
  },
  {
    en: "Supplier opening balance requires source reconciliation before Factory sack confirmation",
    ar: "طابق رصيد المورد الافتتاحي مع المصدر قبل تأكيد كيس المصنع",
    fr: "Rapprochez le solde d’ouverture du fournisseur avec la source avant de confirmer le sac usine",
  },
  {
    en: "Original intake request is not bound to this Factory reservation",
    ar: "طلب الاستلام الأصلي غير مرتبط بحجز المصنع هذا",
    fr: "La demande de réception initiale n’est pas liée à cette réservation usine",
  },
  { en: "Factory reservation not found", ar: "لم يُعثر على حجز المصنع", fr: "Réservation usine introuvable" },
  {
    en: "Factory reservation and intake do not reconcile",
    ar: "لا يتطابق حجز المصنع مع سجل الاستلام",
    fr: "La réservation usine et la réception ne concordent pas",
  },
  {
    en: "Factory source claim changed",
    ar: "تغيّر ارتباط السجل بمصدر المصنع",
    fr: "Le rattachement à la source usine a changé",
  },
  {
    en: "Factory charge allocation differs from the reviewed reservation; reconcile before confirmation",
    ar: "يختلف توزيع رسوم المصنع عن الحجز الذي تمت مراجعته. طابقه قبل التأكيد",
    fr: "La répartition des frais usine diffère de la réservation vérifiée. Rapprochez-la avant de confirmer",
  },
  {
    en: "Existing supplier credit requires source reconciliation before a new Factory payable can be posted",
    ar: "طابق الرصيد الدائن القائم للمورد مع مصدره قبل تسجيل مستحق مصنع جديد",
    fr: "Rapprochez le crédit fournisseur existant avec sa source avant de comptabiliser une nouvelle dette usine",
  },
  {
    en: "Use the verified Factory reservation for this linked supplier",
    ar: "استخدم حجز المصنع المتحقَّق منه لهذا المورد المرتبط",
    fr: "Utilisez la réservation usine vérifiée pour ce fournisseur lié",
  },
  {
    en: "Sack or invoice already received; reconcile the existing payable",
    ar: "سبق استلام الكيس أو الفاتورة. طابق المستحق القائم",
    fr: "Le sac ou la facture a déjà été reçu. Rapprochez la dette existante",
  },
  {
    en: "Receipt date cannot be in the future",
    ar: "لا يجوز أن يكون تاريخ الاستلام في المستقبل",
    fr: "La date de réception ne peut pas être future",
  },
  {
    en: "Receipt date is in a closed accounting period",
    ar: "يقع تاريخ الاستلام ضمن فترة محاسبية مقفلة",
    fr: "La date de réception se situe dans une période comptable clôturée",
  },
  {
    en: "Receipt date precedes Retail inventory opening",
    ar: "يسبق تاريخ الاستلام افتتاح مخزون التجزئة",
    fr: "La date de réception précède l’ouverture du stock de vente au détail",
  },
  {
    en: "Sack cost is outside supported accounting precision",
    ar: "تقع تكلفة الكيس خارج حدود الدقة المحاسبية المدعومة",
    fr: "Le coût du sac dépasse la précision comptable prise en charge",
  },
  {
    en: "Unexpected accounting replay; reconcile sack",
    ar: "تكرّر القيد المحاسبي على نحو غير متوقع. طابق سجل الكيس",
    fr: "Répétition inattendue de la comptabilisation. Rapprochez le sac",
  },
  {
    en: "A zero-cost sack has no payable to book or adopt",
    ar: "لا يوجد مستحق لقيده أو اعتماده لكيس عديم التكلفة",
    fr: "Un sac à coût nul n’a aucune dette à comptabiliser ou à reprendre",
  },
  {
    en: "Sale retry must use the original sale location",
    ar: "يجب استخدام موقع البيع الأصلي عند إعادة المحاولة",
    fr: "Une nouvelle tentative doit utiliser le site de la vente initiale",
  },
  { en: "Sale item was not created", ar: "لم يُنشأ بند البيع", fr: "La ligne de vente n’a pas été créée" },
  {
    en: "Missing tracked return stock snapshot",
    ar: "بيانات المخزون المرتجع المتتبَّع المحفوظة مفقودة",
    fr: "Instantané du stock retourné suivi manquant",
  },
  {
    en: "Location inventory values do not add up to the company total",
    ar: "لا يطابق مجموع قيم المخزون في المواقع إجمالي الشركة",
    fr: "La somme des valeurs de stock par site ne correspond pas au total de la société",
  },
  {
    en: "A pinned stock account is missing from the active company",
    ar: "أحد حسابات المخزون المعيّنة مفقود من الشركة النشطة",
    fr: "Un compte de stock affecté est introuvable dans la société active",
  },
  { en: "Pending sack ${input.sackReference}", ar: "الكيس المعلّق {{0}}", fr: "Sac en attente {{0}}" },
  { en: "Invalid invoice date", ar: "تاريخ الفاتورة غير صالح", fr: "Date de facture non valide" },
  {
    en: "Unsupported sack exchange rate",
    ar: "سعر صرف الكيس غير مدعوم",
    fr: "Taux de change du sac non pris en charge",
  },
  {
    en: "Sack value exceeds supported base ledger precision",
    ar: "تتجاوز قيمة الكيس دقة دفتر الأستاذ بالعملة الأساسية",
    fr: "La valeur du sac dépasse la précision du grand livre en devise de base",
  },
  {
    en: "Sack value is below supported ledger precision",
    ar: "قيمة الكيس أقل من أصغر قيمة يمكن تسجيلها في دفتر الأستاذ",
    fr: "La valeur du sac est inférieure à la précision du grand livre",
  },
  { en: "Retail company required", ar: "يجب اختيار شركة تجزئة", fr: "Une société de vente au détail est requise" },
  {
    en: "Request ID was already used for a different receipt",
    ar: "سبق استخدام معرّف الطلب لسند استلام آخر",
    fr: "Cet identifiant de demande a déjà servi pour une autre réception",
  },
  {
    en: "Supplier is not active in this company",
    ar: "المورد غير نشط في هذه الشركة",
    fr: "Le fournisseur n’est pas actif dans cette société",
  },
  {
    en: "Sack or supplier invoice already received",
    ar: "سبق استلام الكيس أو فاتورة المورد",
    fr: "Le sac ou la facture fournisseur a déjà été reçu",
  },
  {
    en: "Invoice date cannot be in the future",
    ar: "لا يجوز أن يكون تاريخ الفاتورة في المستقبل",
    fr: "La date de facture ne peut pas être future",
  },
  {
    en: "Invoice date precedes inventory opening",
    ar: "يسبق تاريخ الفاتورة افتتاح المخزون",
    fr: "La date de facture précède l’ouverture du stock",
  },
  {
    en: "Pending receipt was not created",
    ar: "لم يُنشأ سند الاستلام المعلّق",
    fr: "La réception en attente n’a pas été créée",
  },
  {
    en: "Unexpected pending receipt accounting replay",
    ar: "تكرّر القيد المحاسبي للاستلام المعلّق على نحو غير متوقع",
    fr: "Répétition comptable inattendue pour la réception en attente",
  },
  { en: "Duplicate sack allocation line", ar: "بند توزيع الكيس مكرّر", fr: "Ligne de répartition du sac en double" },
  {
    en: "Invalid sack range coverage or provenance",
    ar: "تغطية نطاق قطع الكيس أو مصدره غير صالح",
    fr: "Couverture ou provenance non valide de la plage de pièces du sac",
  },
  {
    en: "Sack range quantity exceeds safe integer precision",
    ar: "تتجاوز كمية النطاق دقة الأعداد الصحيحة الآمنة",
    fr: "La quantité de la plage dépasse la précision des entiers sûrs",
  },
  {
    en: "Sack allocation no longer reconciles",
    ar: "لم يعد توزيع الكيس متطابقاً",
    fr: "La répartition du sac ne concorde plus",
  },
  {
    en: "Missing original sack allocation",
    ar: "توزيع الكيس الأصلي مفقود",
    fr: "Répartition initiale du sac manquante",
  },
  {
    en: "An active location and its stock inventory asset account are required",
    ar: "يلزم موقع نشط وحساب أصل المخزون المرتبط به",
    fr: "Un site actif et son compte d’actif de stock sont requis",
  },
  {
    en: "Request already used for different sack details",
    ar: "استُخدم الطلب لبيانات كيس أخرى",
    fr: "La demande a déjà servi pour d’autres données de sac",
  },
  {
    en: "Factory reservation company mismatch",
    ar: "لا تتطابق شركة حجز المصنع",
    fr: "La société de la réservation usine ne correspond pas",
  },
  {
    en: "Factory reservation already has a sack intake",
    ar: "يوجد سجل استلام كيس لحجز المصنع بالفعل",
    fr: "La réservation usine possède déjà une réception de sac",
  },
  { en: "Invalid sack cost", ar: "تكلفة الكيس غير صالحة", fr: "Coût du sac non valide" },
  {
    en: "Invalid receipt exchange rate",
    ar: "سعر صرف الاستلام غير صالح",
    fr: "Taux de change de réception non valide",
  },
  {
    en: "Supplier and receiving location must be active in this company",
    ar: "يجب أن يكون المورد وموقع الاستلام نشطين في هذه الشركة",
    fr: "Le fournisseur et le site de réception doivent être actifs dans cette société",
  },
  {
    en: "Sack reference already has an intake or receipt",
    ar: "يوجد سجل أو سند استلام لمرجع الكيس هذا بالفعل",
    fr: "Cette référence de sac possède déjà un dossier ou un bon de réception",
  },
  {
    en: "Use the existing Factory reservation instead",
    ar: "استخدم حجز المصنع القائم",
    fr: "Utilisez la réservation usine existante",
  },
  { en: "Sack draft not saved", ar: "لم تُحفظ مسودة الكيس", fr: "Le brouillon du sac n’a pas été enregistré" },
  {
    en: "Only unposted sack intake drafts can be discarded",
    ar: "يمكن إلغاء مسودات استلام الأكياس غير المرحّلة فقط",
    fr: "Seuls les brouillons de réception de sacs non comptabilisés peuvent être abandonnés",
  },
  {
    en: "A posted invoice is bound to this sack; it cannot be discarded",
    ar: "توجد فاتورة مرحلة مرتبطة بهذا الكيس. يتعذر إلغاء المسودة",
    fr: "Une facture comptabilisée est liée à ce sac. Il est impossible de l’abandonner",
  },
  {
    en: "Sack intake changed; reopen it before discarding",
    ar: "تغيّر سجل الاستلام. أعد فتحه قبل إلغاء المسودة",
    fr: "La réception a changé. Rouvrez-la avant de l’abandonner",
  },
  {
    en: "Receiving location is not active in this company",
    ar: "موقع الاستلام غير نشط في هذه الشركة",
    fr: "Le lieu de réception n’est pas actif dans cette société",
  },
];
