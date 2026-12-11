import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackMovementMessages: readonly Phase3SharedUiEntry[] = [
  { en: "Offload sack ${sack.sackReference}", ar: "تفريغ الكيس {{0}}", fr: "Décharger le sac {{0}}" },
  { en: "Submitted sack not found", ar: "لم يُعثر على الكيس المعتمد", fr: "Sac validé introuvable" },
  {
    en: "Sack changed; reload before offloading",
    ar: "تغيّر الكيس. أعد تحميله قبل التفريغ",
    fr: "Le sac a changé. Rechargez-le avant de le décharger",
  },
  {
    en: "Offload cannot precede sack submission",
    ar: "لا يجوز أن يسبق التفريغ اعتماد الكيس",
    fr: "Le déchargement ne peut pas précéder la validation du sac",
  },
  {
    en: "Both locations must be active in this company",
    ar: "يجب أن يكون الموقعان نشطين في هذه الشركة",
    fr: "Les deux sites doivent être actifs dans cette société",
  },
  {
    en: "Destination inventory must be an active non-pending asset",
    ar: "يجب أن يكون حساب مخزون الوجهة حساب أصل نشطاً وغير معلّق",
    fr: "Le stock de destination doit correspondre à un actif actif et non en attente",
  },
  {
    en: "Offload account mapping changed; reconcile prior transfers first",
    ar: "تغيّرت حسابات التفريغ المرتبطة. طابق التحويلات السابقة أولاً",
    fr: "Les comptes associés au déchargement ont changé. Rapprochez les transferts antérieurs",
  },
  { en: "Offload event was not created", ar: "لم تُسجَّل عملية التفريغ", fr: "Le déchargement n’a pas été enregistré" },
  {
    en: "Offload transfer journal missing",
    ar: "قيد تحويل التفريغ مفقود",
    fr: "Écriture de transfert de déchargement manquante",
  },
  {
    en: "Active company changed; reopen sack offload",
    ar: "تغيّرت الشركة النشطة. أعد فتح تفريغ الأكياس",
    fr: "La société active a changé. Rouvrez le déchargement des sacs",
  },
  {
    en: "Duplicate sack selection",
    ar: "اختير الكيس نفسه أكثر من مرة",
    fr: "Le même sac est sélectionné plusieurs fois",
  },
  {
    en: "Too many partial item rows; split the bulk offload",
    ar: "عدد بنود الأصناف الجزئية كبير. قسّم عملية التفريغ الجماعي",
    fr: "Trop de lignes d’articles partiellement déchargées. Fractionnez le déchargement groupé",
  },
  {
    en: "Request ID already used for different offload",
    ar: "استُخدم معرّف الطلب لعملية تفريغ أخرى",
    fr: "Cet identifiant de demande a déjà servi pour un autre déchargement",
  },
  {
    en: "Offload date is in a closed accounting period",
    ar: "يقع تاريخ التفريغ ضمن فترة محاسبية مقفلة",
    fr: "La date de déchargement se situe dans une période comptable clôturée",
  },
  { en: "Bulk offload event missing", ar: "عملية التفريغ الجماعي مفقودة", fr: "Déchargement groupé manquant" },
  {
    en: "Bulk offload exceeds supported size; split into smaller groups",
    ar: "تتجاوز عملية التفريغ الجماعي الحجم المدعوم. قسّم الأكياس إلى مجموعات أصغر",
    fr: "Le déchargement groupé dépasse la taille prise en charge. Sélectionnez de plus petits groupes",
  },
  { en: "Sack", ar: "كيس", fr: "Sac" },
  {
    en: "Invalid aggregate gain alongside tracked stock",
    ar: "زيادة غير صالحة في الإجمالي بوجود مخزون متتبَّع",
    fr: "Augmentation du total incohérente avec le stock suivi",
  },
  {
    en: "Original transferred pieces are no longer available; first return them to this location",
    ar: "لم تعد القطع المنقولة أصلاً متاحة. أعدها أولاً إلى هذا الموقع",
    fr: "Les pièces transférées initialement ne sont plus disponibles. Ramenez-les d’abord sur ce site",
  },
  {
    en: "Transfer cost exceeds aggregate precision",
    ar: "تتجاوز تكلفة التحويل دقة الإجمالي المدعومة",
    fr: "Le coût du transfert dépasse la précision du total",
  },
  {
    en: "Import quantity is below the receipt-owned stock",
    ar: "الكمية المستوردة أقل من المخزون المرتبط بسند الاستلام",
    fr: "La quantité importée est inférieure au stock rattaché à la réception",
  },
  { en: "Pending sack not found", ar: "لم يُعثر على الكيس المعلّق", fr: "Sac en attente introuvable" },
  {
    en: "Pending sack accounting snapshot missing",
    ar: "بيانات القيد المحاسبي المحفوظة للكيس المعلّق مفقودة",
    fr: "L’instantané comptable du sac en attente est manquant",
  },
  {
    en: "Retail stock valuation snapshot missing",
    ar: "بيانات تقييم مخزون التجزئة المحفوظة مفقودة",
    fr: "L’instantané de valorisation du stock de vente au détail est manquant",
  },
  {
    en: "Offload snapshot identity mismatch",
    ar: "لا يتطابق معرّف سجل التفريغ المحفوظ",
    fr: "L’identifiant de l’instantané de déchargement ne correspond pas",
  },
  {
    en: "Inventory quantity exceeds supported precision",
    ar: "تتجاوز كمية المخزون الدقة المدعومة",
    fr: "La quantité en stock dépasse la précision prise en charge",
  },
  {
    en: "Active company changed; reopen Location Inventory",
    ar: "تغيّرت الشركة النشطة. أعد فتح مخزون المواقع",
    fr: "La société active a changé. Rouvrez le stock par site",
  },
  {
    en: "Location does not belong to this company",
    ar: "لا يتبع الموقع لهذه الشركة",
    fr: "Le site n’appartient pas à cette société",
  },
  {
    en: "Supplier does not belong to this company",
    ar: "لا يتبع المورد لهذه الشركة",
    fr: "Le fournisseur n’appartient pas à cette société",
  },
  {
    en: "One or more submitted sacks were not found",
    ar: "تعذّر العثور على كيس معتمد واحد أو أكثر",
    fr: "Un ou plusieurs sacs validés sont introuvables",
  },
  {
    en: "Too many receiving rows; select fewer sacks",
    ar: "عدد بنود الاستلام كبير. حدّد عدداً أقل من الأكياس",
    fr: "Trop de lignes de réception. Sélectionnez moins de sacs",
  },
  { en: "Missing original sack item", ar: "صنف الكيس الأصلي مفقود", fr: "Article initial du sac manquant" },
  {
    en: "Active company changed; reopen the report",
    ar: "تغيّرت الشركة النشطة. أعد فتح التقرير",
    fr: "La société active a changé. Rouvrez le rapport",
  },
  { en: "Receive sack", ar: "استلام الكيس", fr: "Réceptionner le sac" },
  {
    en: "Dispatch custody events no longer match the transfer",
    ar: "لم تعد حركات عهدة الشحنة تطابق التحويل",
    fr: "Les mouvements de garde de l’expédition ne correspondent plus au transfert",
  },
  {
    en: "Dispatch custody identity changed",
    ar: "تغيّر معرّف عهدة الشحنة",
    fr: "L’identifiant de garde de l’expédition a changé",
  },
  {
    en: "Transfer contents do not match its dispatch event",
    ar: "لا تطابق محتويات التحويل سجل الشحن",
    fr: "Le contenu du transfert ne correspond pas à son expédition",
  },
  {
    en: "Dispatch booked cost changed",
    ar: "تغيّرت تكلفة الشحنة المثبتة دفترياً",
    fr: "Le coût comptabilisé de l’expédition a changé",
  },
  {
    en: "Dispatch piece ownership changed",
    ar: "تغيّرت ملكية القطع المشحونة",
    fr: "Le rattachement des pièces expédiées a changé",
  },
  {
    en: "Dispatched quantity or cost does not reconcile",
    ar: "لا تتطابق كمية الشحنة أو تكلفتها",
    fr: "La quantité ou le coût de l’expédition ne concorde pas",
  },
  { en: "Reverse stock distribution of", ar: "عكس توزيع مخزون", fr: "Annuler la répartition du stock de" },
  {
    en: "Reversal cannot precede submission or offload",
    ar: "لا يجوز أن يسبق العكس الاعتماد أو التفريغ",
    fr: "La contrepassation ne peut pas précéder la validation ou le déchargement",
  },
  {
    en: "Receive the dispatched stock before reversing this receipt",
    ar: "استلم المخزون المشحون قبل عكس سند الاستلام هذا",
    fr: "Réceptionnez le stock expédié avant d’annuler cette réception",
  },
  {
    en: "Return and restock the original POS sale item #",
    ar: "أرجع بند بيع نقطة البيع الأصلي وأعده للمخزون، رقم",
    fr: "Retournez et remettez en stock l’article vendu à la caisse nº",
  },
  {
    en: "Written-off pieces cannot be returned to the supplier as physical stock",
    ar: "لا يمكن إرجاع القطع المشطوبة إلى المورد كمخزون فعلي",
    fr: "Les pièces sorties pour perte ne peuvent pas être retournées physiquement au fournisseur",
  },
  {
    en: "Missing location asset evidence for offloaded pieces",
    ar: "مستند أصل الموقع للقطع المفرّغة مفقود",
    fr: "Justificatif d’actif par site manquant pour les pièces déchargées",
  },
  { en: "Original allocation is missing", ar: "التوزيع الأصلي مفقود", fr: "Répartition initiale manquante" },
  {
    en: "Offload reversal does not restore the entire booked asset",
    ar: "عكس التفريغ لا يعيد كامل قيمة الأصل المسجّلة",
    fr: "L’annulation du déchargement ne rétablit pas la totalité de l’actif comptabilisé",
  },
  {
    en: "Missing transfer evidence for sack location",
    ar: "مستند التحويل الخاص بموقع الكيس مفقود",
    fr: "Justificatif de transfert manquant pour le site du sac",
  },
  {
    en: "Original custody allocation is missing",
    ar: "توزيع العهدة الأصلي مفقود",
    fr: "La répartition initiale de garde est manquante",
  },
  {
    en: "Sack custody operation is missing",
    ar: "عملية عهدة الكيس مفقودة",
    fr: "L’opération de garde du sac est manquante",
  },
  {
    en: "Invalid custody posting identity",
    ar: "معرّف قيد العهدة غير صالح",
    fr: "Identifiant d’écriture de garde non valide",
  },
  {
    en: "Original transfer range cost or coverage changed",
    ar: "تغيّرت تكلفة نطاق التحويل الأصلي أو تغطيته",
    fr: "Le coût ou la couverture de la plage transférée d’origine a changé",
  },
  {
    en: "Transferred booked cost does not match original pieces",
    ar: "لا تطابق تكلفة التحويل المسجّلة القطع الأصلية",
    fr: "Le coût comptabilisé du transfert ne correspond pas aux pièces initiales",
  },
  {
    en: "Current piece is missing from its original custody transfer",
    ar: "القطعة الحالية غير موجودة في تحويل عهدتها الأصلي",
    fr: "La pièce actuelle est absente de son transfert de garde initial",
  },
  {
    en: "Sack transfer journal is missing, changed or reversed",
    ar: "قيد تحويل الكيس مفقود أو معدّل أو معكوس",
    fr: "L’écriture de transfert du sac est manquante, modifiée ou contrepassée",
  },
  { en: "Location inventory by sack", ar: "مخزون المواقع حسب الكيس", fr: "Stock par site et par sac" },
  {
    en: "Excel export requires the complete filtered location inventory",
    ar: "يتطلب التصدير إلى Excel كل مخزون المواقع المطابق للتصفية",
    fr: "L’export Excel exige toutes les lignes de stock par site correspondant aux filtres",
  },
];
