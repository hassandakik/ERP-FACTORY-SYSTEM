import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

// Interface text that reached main on 2026-12-01 and 2026-12-02 after the catch-up catalog merged:
// FX wallet payments, the unified accounting and group consolidation pages, Daybook and account
// statements, Bulk Stock Correction, stock tracking, ERP navigation, intercompany lifecycle pages,
// rentals in Kwacha, and the WhatsApp delivery and export-visibility messages the API returns.
export const mainCatchUpTranslationsPart5: readonly Phase3SharedUiEntry[] = [
  // Accounting: FX agent wallet payments
  {
    en: "Loading supplier EUR balance…",
    ar: "جارٍ تحميل رصيد المورد باليورو…",
    fr: "Chargement du solde fournisseur en EUR…",
  },
  { en: "Recipient receives", ar: "يستلم المستفيد", fr: "Le bénéficiaire reçoit" },
  { en: "Agent EUR deduction", ar: "خصم اليورو من الوكيل", fr: "Déduction EUR de l’agent" },
  {
    en: "Ledger mismatch: reconcile the FX wallet before paying.",
    ar: "عدم تطابق في الدفتر: قم بتسوية محفظة العملات قبل الدفع.",
    fr: "Écart de grand livre : rapprochez le portefeuille de devises avant de payer.",
  },
  {
    en: "Insufficient EUR held by this agent.",
    ar: "رصيد اليورو لدى هذا الوكيل غير كافٍ.",
    fr: "EUR insuffisants détenus par cet agent.",
  },
  {
    en: "Amount exceeds supplier EUR balance.",
    ar: "المبلغ يتجاوز رصيد المورد باليورو.",
    fr: "Le montant dépasse le solde fournisseur en EUR.",
  },
  { en: "Pay EUR directly", ar: "الدفع باليورو مباشرة", fr: "Payer directement en EUR" },
  { en: "Pay USD (exchange)", ar: "الدفع بالدولار (صرف)", fr: "Payer en USD (change)" },
  {
    en: "Agreed payment rate — USD per 1 EUR",
    ar: "سعر الدفع المتفق عليه — دولار لكل 1 يورو",
    fr: "Taux de paiement convenu — USD pour 1 EUR",
  },
  {
    en: "Use one factory supplier or USD ledger recipient (not the FX agent itself) per payment.",
    ar: "استخدم مورد مصنع واحدًا أو مستفيدًا واحدًا من حسابات الدولار (وليس وكيل العملات نفسه) لكل دفعة.",
    fr: "Utilisez un seul fournisseur d’usine ou un seul bénéficiaire de compte USD (pas l’agent de change lui-même) par paiement.",
  },
  { en: "Payment details required", ar: "تفاصيل الدفع مطلوبة", fr: "Détails du paiement requis" },
  { en: "Supplier advance (EUR)", ar: "سلفة المورد (يورو)", fr: "Avance fournisseur (EUR)" },
  {
    en: "Choose an FX agent wallet",
    ar: "اختر محفظة وكيل العملات",
    fr: "Choisissez un portefeuille d’agent de change",
  },
  {
    en: "FX payments must be posted online",
    ar: "يجب ترحيل مدفوعات العملات عبر الاتصال بالإنترنت",
    fr: "Les paiements en devises doivent être comptabilisés en ligne",
  },
  {
    en: "FX agent ledger needs reconciliation",
    ar: "دفتر وكيل العملات يحتاج إلى تسوية",
    fr: "Le grand livre de l’agent de change doit être rapproché",
  },
  {
    en: "Wait until the supplier's currency balance has loaded",
    ar: "انتظر حتى يتم تحميل رصيد المورد بالعملة",
    fr: "Attendez le chargement du solde en devise du fournisseur",
  },
  {
    en: "FX payments cannot be optional vouchers",
    ar: "لا يمكن أن تكون مدفوعات العملات سندات اختيارية",
    fr: "Les paiements en devises ne peuvent pas être des pièces facultatives",
  },
  {
    en: "Enter the negotiated USD per EUR payment rate",
    ar: "أدخل سعر الدفع المتفاوض عليه بالدولار لكل يورو",
    fr: "Saisissez le taux de paiement négocié en USD par EUR",
  },
  {
    en: "FX agent payment supports one beneficiary per voucher",
    ar: "دفعة وكيل العملات تدعم مستفيدًا واحدًا لكل سند",
    fr: "Le paiement par agent de change accepte un seul bénéficiaire par pièce",
  },
  {
    en: "Choose a factory supplier or ledger account as the beneficiary",
    ar: "اختر مورد مصنع أو حسابًا في الدفتر كمستفيد",
    fr: "Choisissez un fournisseur d’usine ou un compte du grand livre comme bénéficiaire",
  },
  {
    en: "FX agent cannot pay itself",
    ar: "لا يمكن لوكيل العملات أن يدفع لنفسه",
    fr: "L’agent de change ne peut pas se payer lui-même",
  },
  {
    en: "Payment must be positive with at most 2 decimal places",
    ar: "يجب أن تكون الدفعة موجبة وبحد أقصى منزلتين عشريتين",
    fr: "Le paiement doit être positif avec au plus 2 décimales",
  },
  { en: "Payment must be positive", ar: "يجب أن تكون الدفعة موجبة", fr: "Le paiement doit être positif" },
  {
    en: "Choose an eligible EUR supplier; broker payments must not exceed the settlement balance",
    ar: "اختر موردًا مؤهلًا باليورو؛ يجب ألا تتجاوز مدفوعات الوسيط رصيد التسوية",
    fr: "Choisissez un fournisseur EUR admissible ; les paiements au courtier ne doivent pas dépasser le solde de règlement",
  },
  {
    en: "FX agent has insufficient EUR for this payment",
    ar: "رصيد اليورو لدى وكيل العملات غير كافٍ لهذه الدفعة",
    fr: "L’agent de change n’a pas assez d’EUR pour ce paiement",
  },
  {
    en: "USD amount cannot be paid precisely at this rate; adjust the amount or rate",
    ar: "لا يمكن دفع مبلغ الدولار بدقة بهذا السعر؛ عدّل المبلغ أو السعر",
    fr: "Le montant en USD ne peut pas être payé exactement à ce taux ; ajustez le montant ou le taux",
  },
  {
    en: "FX agent Payment Voucher requires the effective date to match the voucher date",
    ar: "يتطلب سند دفع وكيل العملات أن يطابق تاريخ السريان تاريخ السند",
    fr: "La pièce de paiement de l’agent de change exige que la date d’effet corresponde à la date de la pièce",
  },
  {
    en: "FX wallet balances could not be loaded",
    ar: "تعذّر تحميل أرصدة محافظ العملات",
    fr: "Impossible de charger les soldes des portefeuilles de devises",
  },

  // Accounting: accounts, Daybook and statements
  { en: "${chip.id} filter", ar: "عامل التصفية {{0}}", fr: "Filtre {{0}}" },
  { en: "Accounts overview figures", ar: "أرقام نظرة عامة على الحسابات", fr: "Chiffres de l’aperçu des comptes" },
  { en: "Accounts with Balance", ar: "الحسابات ذات الرصيد", fr: "Comptes avec solde" },
  { en: "Transaction layout", ar: "تخطيط المعاملات", fr: "Disposition des transactions" },
  {
    en: "Failed to load this account period",
    ar: "تعذّر تحميل فترة هذا الحساب",
    fr: "Impossible de charger la période de ce compte",
  },
  {
    en: "Loading account transactions…",
    ar: "جارٍ تحميل معاملات الحساب…",
    fr: "Chargement des transactions du compte…",
  },
  { en: "Account Name / Code", ar: "اسم الحساب / الرمز", fr: "Nom du compte / code" },
  { en: "Unable to open WhatsApp rule", ar: "تعذّر فتح قاعدة واتساب", fr: "Impossible d’ouvrir la règle WhatsApp" },
  {
    en: "Wait for the account rule to load or reopen the account.",
    ar: "انتظر تحميل قاعدة الحساب أو أعد فتح الحساب.",
    fr: "Attendez le chargement de la règle du compte ou rouvrez le compte.",
  },
  { en: "Unable to load WhatsApp rule", ar: "تعذّر تحميل قاعدة واتساب", fr: "Impossible de charger la règle WhatsApp" },
  {
    en: "Account changed; reopen WhatsApp settings",
    ar: "تغيّر الحساب؛ أعد فتح إعدادات واتساب",
    fr: "Le compte a changé ; rouvrez les paramètres WhatsApp",
  },
  {
    en: "Account changed; reopen the statement",
    ar: "تغيّر الحساب؛ أعد فتح الكشف",
    fr: "Le compte a changé ; rouvrez le relevé",
  },
  {
    en: "An account and start date are required",
    ar: "الحساب وتاريخ البدء مطلوبان",
    fr: "Un compte et une date de début sont requis",
  },
  {
    en: "Failed to fetch the opening balance",
    ar: "تعذّر جلب الرصيد الافتتاحي",
    fr: "Impossible de récupérer le solde d’ouverture",
  },
  { en: "All entries", ar: "جميع القيود", fr: "Toutes les écritures" },
  { en: "Exclude optional", ar: "استبعاد الاختيارية", fr: "Exclure les facultatives" },
  { en: "Only optional", ar: "الاختيارية فقط", fr: "Facultatives uniquement" },
  { en: "Void voucher?", ar: "إلغاء السند؟", fr: "Annuler la pièce ?" },
  { en: "Unsupported account type", ar: "نوع حساب غير مدعوم", fr: "Type de compte non pris en charge" },
  {
    en: "Provide comma-separated order IDs",
    ar: "أدخل أرقام الطلبات مفصولة بفواصل",
    fr: "Indiquez des identifiants de commande séparés par des virgules",
  },
  {
    en: "Up to 150 valid order IDs are allowed",
    ar: "يُسمح بما يصل إلى 150 رقم طلب صالحًا",
    fr: "Jusqu’à 150 identifiants de commande valides sont autorisés",
  },

  // Accounting: unified accounting dashboard, rollout and group consolidation
  {
    en: "Could not load consolidation report",
    ar: "تعذّر تحميل تقرير التوحيد",
    fr: "Impossible de charger le rapport de consolidation",
  },
  {
    en: "Reading member company accounting",
    ar: "جارٍ قراءة محاسبة الشركات الأعضاء",
    fr: "Lecture de la comptabilité des sociétés membres",
  },
  { en: "Consolidation views", ar: "عروض التوحيد", fr: "Vues de consolidation" },
  {
    en: "No matching intercompany balances",
    ar: "لا توجد أرصدة مطابقة بين الشركات",
    fr: "Aucun solde intersociétés correspondant",
  },
  {
    en: "Reading posted financial records",
    ar: "جارٍ قراءة السجلات المالية المرحّلة",
    fr: "Lecture des écritures financières comptabilisées",
  },
  {
    en: "Could not load accounting dashboard",
    ar: "تعذّر تحميل لوحة المحاسبة",
    fr: "Impossible de charger le tableau de bord comptable",
  },
  { en: "Accounting figures unavailable", ar: "الأرقام المحاسبية غير متاحة", fr: "Chiffres comptables indisponibles" },
  { en: "Accounting dashboard", ar: "لوحة المحاسبة", fr: "Tableau de bord comptable" },
  { en: "Accounting rollout", ar: "تطبيق المحاسبة", fr: "Déploiement comptable" },
  {
    en: "Loading current company trial balance, policy and metadata controls",
    ar: "جارٍ تحميل ميزان المراجعة للشركة الحالية وضوابط السياسة والبيانات الوصفية",
    fr: "Chargement de la balance de la société, de la politique et des contrôles de métadonnées",
  },
  {
    en: "Could not load release readiness",
    ar: "تعذّر تحميل جاهزية الإصدار",
    fr: "Impossible de charger l’état de préparation de la mise en production",
  },
  {
    en: "No reviews are recorded for the current deployed revision",
    ar: "لا توجد مراجعات مسجّلة للمراجعة المنشورة حاليًا",
    fr: "Aucune revue n’est enregistrée pour la révision actuellement déployée",
  },
  {
    en: "Loading release policy",
    ar: "جارٍ تحميل سياسة الإصدار",
    fr: "Chargement de la politique de mise en production",
  },
  {
    en: "Could not load release policy",
    ar: "تعذّر تحميل سياسة الإصدار",
    fr: "Impossible de charger la politique de mise en production",
  },
  {
    en: "Release policy unavailable for this company",
    ar: "سياسة الإصدار غير متاحة لهذه الشركة",
    fr: "Politique de mise en production indisponible pour cette société",
  },
  { en: "Loading transfer evidence", ar: "جارٍ تحميل أدلة التحويل", fr: "Chargement des justificatifs de transfert" },
  {
    en: "Could not load transfer evidence",
    ar: "تعذّر تحميل أدلة التحويل",
    fr: "Impossible de charger les justificatifs de transfert",
  },
  { en: "No matching transfers", ar: "لا توجد تحويلات مطابقة", fr: "Aucun transfert correspondant" },
  {
    en: "No booked amounts in this section",
    ar: "لا توجد مبالغ مسجّلة في هذا القسم",
    fr: "Aucun montant comptabilisé dans cette section",
  },
  {
    en: "Load cost-valued ERP and Factory stock comparison (management memo)",
    ar: "تحميل مقارنة مخزون ERP والمصنع المقيّم بالتكلفة (مذكرة إدارية)",
    fr: "Charger la comparaison des stocks ERP et usine valorisés au coût (note de gestion)",
  },
  { en: "No matching account balances", ar: "لا توجد أرصدة حسابات مطابقة", fr: "Aucun solde de compte correspondant" },
  { en: "Loading accessible companies", ar: "جارٍ تحميل الشركات المتاحة", fr: "Chargement des sociétés accessibles" },
  {
    en: "Could not load accessible companies",
    ar: "تعذّر تحميل الشركات المتاحة",
    fr: "Impossible de charger les sociétés accessibles",
  },

  // ERP navigation and pages
  { en: "Accounting Tools", ar: "أدوات المحاسبة", fr: "Outils comptables" },
  { en: "Accounting Toolbox", ar: "صندوق أدوات المحاسبة", fr: "Boîte à outils comptable" },
  { en: "Others", ar: "أخرى", fr: "Autres" },
  { en: "Ticket Management", ar: "إدارة التذاكر", fr: "Gestion des tickets" },
  { en: "Supplier Profit Review", ar: "مراجعة أرباح الموردين", fr: "Revue de la marge fournisseurs" },
  { en: "Market Price Analysis", ar: "تحليل أسعار السوق", fr: "Analyse des prix du marché" },
  { en: "Bulk Stock Correction", ar: "تصحيح المخزون المجمّع", fr: "Correction groupée du stock" },
  {
    en: "Unable to load some agent accounts",
    ar: "تعذّر تحميل بعض حسابات الوكلاء",
    fr: "Impossible de charger certains comptes d’agents",
  },
  { en: "Opening agent statement…", ar: "جارٍ فتح كشف الوكيل…", fr: "Ouverture du relevé de l’agent…" },
  { en: "Loading agents…", ar: "جارٍ تحميل الوكلاء…", fr: "Chargement des agents…" },
  { en: "Loading agent statement…", ar: "جارٍ تحميل كشف الوكيل…", fr: "Chargement du relevé de l’agent…" },
  {
    en: "Could not load net position details",
    ar: "تعذّر تحميل تفاصيل صافي المركز",
    fr: "Impossible de charger le détail de la position nette",
  },
  {
    en: "Loading net position details…",
    ar: "جارٍ تحميل تفاصيل صافي المركز…",
    fr: "Chargement du détail de la position nette…",
  },
  {
    en: "No net position details available",
    ar: "لا تتوفر تفاصيل لصافي المركز",
    fr: "Aucun détail de position nette disponible",
  },
  { en: "Export Excel (Monthly)", ar: "تصدير Excel (شهري)", fr: "Exporter Excel (mensuel)" },
  {
    en: "Verifying the ERP warehouse and INVENTORY account…",
    ar: "جارٍ التحقق من مستودع ERP وحساب INVENTORY…",
    fr: "Vérification de l’entrepôt ERP et du compte INVENTORY…",
  },
  {
    en: "Could not verify the ERP warehouse and INVENTORY account",
    ar: "تعذّر التحقق من مستودع ERP وحساب INVENTORY",
    fr: "Impossible de vérifier l’entrepôt ERP et le compte INVENTORY",
  },
  {
    en: "Loading linked container records…",
    ar: "جارٍ تحميل سجلات الحاويات المرتبطة…",
    fr: "Chargement des conteneurs liés…",
  },
  { en: "No linked container records", ar: "لا توجد سجلات حاويات مرتبطة", fr: "Aucun conteneur lié" },
  {
    en: "Could not load linked containers",
    ar: "تعذّر تحميل الحاويات المرتبطة",
    fr: "Impossible de charger les conteneurs liés",
  },
  {
    en: "Loading linked purchase order…",
    ar: "جارٍ تحميل أمر الشراء المرتبط…",
    fr: "Chargement du bon de commande lié…",
  },
  {
    en: "Could not load the linked purchase order",
    ar: "تعذّر تحميل أمر الشراء المرتبط",
    fr: "Impossible de charger le bon de commande lié",
  },

  // Inventory and logistics: Bulk Stock Correction and stock tracking
  { en: "Import Excel or CSV", ar: "استيراد Excel أو CSV", fr: "Importer Excel ou CSV" },
  {
    en: "Paste stock history or import Excel",
    ar: "الصق سجل المخزون أو استورد Excel",
    fr: "Collez l’historique du stock ou importez Excel",
  },
  { en: "Load pasted rows", ar: "تحميل الصفوف الملصقة", fr: "Charger les lignes collées" },
  { en: "Find original vouchers", ar: "البحث عن السندات الأصلية", fr: "Rechercher les pièces d’origine" },
  {
    en: "Use MM/DD/YYYY or YYYY-MM-DD. Blank removal quantities are skipped. Only exact date, location, item and produced-quantity matches can be applied.",
    ar: "استخدم MM/DD/YYYY أو YYYY-MM-DD. يتم تخطي كميات الإزالة الفارغة. لا يمكن تطبيق إلا التطابقات الدقيقة في التاريخ والموقع والصنف والكمية المنتجة.",
    fr: "Utilisez MM/DD/YYYY ou YYYY-MM-DD. Les quantités de retrait vides sont ignorées. Seules les correspondances exactes de date, d’emplacement, d’article et de quantité produite peuvent être appliquées.",
  },
  {
    en: "Set matched rows to full removal",
    ar: "تعيين الصفوف المطابقة للإزالة الكاملة",
    fr: "Définir les lignes correspondantes en retrait total",
  },
  {
    en: "Duplicate original line selected. Clear one of the removal quantities.",
    ar: "تم اختيار سطر أصلي مكرر. امسح إحدى كميات الإزالة.",
    fr: "Ligne d’origine sélectionnée en double. Effacez l’une des quantités de retrait.",
  },
  {
    en: "Every nonzero removal must be within the produced quantity and matched to an original voucher.",
    ar: "يجب أن تكون كل إزالة غير صفرية ضمن الكمية المنتجة ومطابقة لسند أصلي.",
    fr: "Chaque retrait non nul doit rester dans la quantité produite et correspondre à une pièce d’origine.",
  },
  { en: "Correction reason (required)", ar: "سبب التصحيح (مطلوب)", fr: "Motif de la correction (obligatoire)" },
  {
    en: "The workbook has no worksheet.",
    ar: "لا يحتوي المصنف على ورقة عمل.",
    fr: "Le classeur ne contient aucune feuille.",
  },
  {
    en: "Incomplete preview. Try again.",
    ar: "المعاينة غير مكتملة. حاول مرة أخرى.",
    fr: "Aperçu incomplet. Réessayez.",
  },
  { en: "Invalid row", ar: "صف غير صالح", fr: "Ligne non valide" },
  { en: "Import between 1 and 500 rows.", ar: "استورد ما بين 1 و500 صف.", fr: "Importez entre 1 et 500 lignes." },
  {
    en: "Could not load the stock item name",
    ar: "تعذّر تحميل اسم صنف المخزون",
    fr: "Impossible de charger le nom de l’article",
  },
  { en: "Loading stock item details…", ar: "جارٍ تحميل تفاصيل صنف المخزون…", fr: "Chargement du détail de l’article…" },
  { en: "Loading stock on the way…", ar: "جارٍ تحميل المخزون في الطريق…", fr: "Chargement du stock en transit…" },
  { en: "Loading container tracking…", ar: "جارٍ تحميل تتبع الحاويات…", fr: "Chargement du suivi des conteneurs…" },
  {
    en: "Search container, plate, supplier, location...",
    ar: "ابحث عن حاوية أو لوحة أو مورد أو موقع...",
    fr: "Rechercher un conteneur, une plaque, un fournisseur, un emplacement...",
  },
  { en: "Search tracking containers", ar: "البحث في حاويات التتبع", fr: "Rechercher les conteneurs suivis" },
  { en: "Filter by shop", ar: "التصفية حسب المتجر", fr: "Filtrer par magasin" },
  { en: "No Truck", ar: "لا توجد شاحنة", fr: "Aucun camion" },
  { en: "All shops", ar: "جميع المتاجر", fr: "Tous les magasins" },
  { en: "Viewing", ar: "عرض", fr: "Affichage" },
  {
    en: "Failed to load Supplier Partner containers",
    ar: "تعذّر تحميل حاويات الشريك المورد",
    fr: "Impossible de charger les conteneurs du partenaire fournisseur",
  },
  {
    en: "Stock Transfer Orders cannot be created manually in Retail mode.",
    ar: "لا يمكن إنشاء أوامر تحويل المخزون يدويًا في وضع التجزئة.",
    fr: "Les ordres de transfert de stock ne peuvent pas être créés manuellement en mode Retail.",
  },

  // Properties and rentals
  {
    en: "Could not load rental units",
    ar: "تعذّر تحميل وحدات الإيجار",
    fr: "Impossible de charger les unités locatives",
  },
  {
    en: "Rental overview uses the current company exchange rate. Contracts, payment entry and posted statements retain their recorded currency.",
    ar: "تستخدم نظرة الإيجار العامة سعر الصرف الحالي للشركة. تحتفظ العقود وإدخال المدفوعات والكشوف المرحّلة بعملتها المسجّلة.",
    fr: "L’aperçu des locations utilise le taux de change actuel de la société. Les contrats, la saisie des paiements et les relevés comptabilisés conservent leur devise enregistrée.",
  },
  { en: "Prepaid Credit", ar: "رصيد مدفوع مسبقًا", fr: "Crédit prépayé" },
  {
    en: "${confirmed.length} processed; some payments need attention",
    ar: "تمت معالجة {{0}}؛ بعض المدفوعات تحتاج إلى مراجعة",
    fr: "{{0}} traité(s) ; certains paiements nécessitent votre attention",
  },
  {
    en: "RENTAL_PAYMENT_DATE_INVALID: use a real YYYY-MM-DD calendar date",
    ar: "RENTAL_PAYMENT_DATE_INVALID: استخدم تاريخًا تقويميًا حقيقيًا بصيغة YYYY-MM-DD",
    fr: "RENTAL_PAYMENT_DATE_INVALID : utilisez une vraie date calendaire au format YYYY-MM-DD",
  },
  { en: "Same company", ar: "الشركة نفسها", fr: "Même société" },
  { en: "Properties company (optional)", ar: "شركة العقارات (اختياري)", fr: "Société immobilière (facultatif)" },
  {
    en: "Kwacha rental payments must use the contract currency; conversion is for display only.",
    ar: "يجب أن تستخدم مدفوعات الإيجار بالكواشا عملة العقد؛ التحويل للعرض فقط.",
    fr: "Les paiements de loyer en kwacha doivent utiliser la devise du contrat ; la conversion sert uniquement à l’affichage.",
  },

  // Reports and exports: API messages shown after export, WhatsApp delivery and approvals
  {
    en: "ERP export visibility requires an authenticated role",
    ar: "تتطلب صلاحية رؤية تصدير ERP دورًا مصادقًا عليه",
    fr: "La visibilité des exports ERP nécessite un rôle authentifié",
  },
  {
    en: "Could not load ERP export visibility",
    ar: "تعذّر تحميل صلاحية رؤية تصدير ERP",
    fr: "Impossible de charger la visibilité des exports ERP",
  },
  {
    en: "WhatsApp upload outcome is unknown. Check the group or GREEN API queue before retrying.",
    ar: "نتيجة الرفع إلى واتساب غير معروفة. تحقق من المجموعة أو قائمة انتظار GREEN API قبل إعادة المحاولة.",
    fr: "Le résultat de l’envoi WhatsApp est inconnu. Vérifiez le groupe ou la file GREEN API avant de réessayer.",
  },
  {
    en: "Green API did not return a message ID. Check the group or queue before retrying.",
    ar: "لم يُرجع Green API معرّف رسالة. تحقق من المجموعة أو قائمة الانتظار قبل إعادة المحاولة.",
    fr: "Green API n’a pas renvoyé d’identifiant de message. Vérifiez le groupe ou la file avant de réessayer.",
  },
  {
    en: "Original approval WhatsApp instance is no longer configured.",
    ar: "لم يعد مثيل واتساب الخاص بالموافقة الأصلية مهيأً.",
    fr: "L’instance WhatsApp de l’approbation d’origine n’est plus configurée.",
  },
  {
    en: "Invalid approved workbook or WhatsApp recipient.",
    ar: "المصنف المعتمد أو مستلم واتساب غير صالح.",
    fr: "Classeur approuvé ou destinataire WhatsApp non valide.",
  },
  {
    en: "Upload timed out or connection failed; check WhatsApp before retrying.",
    ar: "انتهت مهلة الرفع أو فشل الاتصال؛ تحقق من واتساب قبل إعادة المحاولة.",
    fr: "L’envoi a expiré ou la connexion a échoué ; vérifiez WhatsApp avant de réessayer.",
  },
  {
    en: "GREEN API accepted the file but did not return a usable message ID.",
    ar: "قبل GREEN API الملف لكنه لم يُرجع معرّف رسالة صالحًا للاستخدام.",
    fr: "GREEN API a accepté le fichier mais n’a pas renvoyé d’identifiant de message utilisable.",
  },
  {
    en: "Green API failed to upload file",
    ar: "فشل Green API في رفع الملف",
    fr: "Green API n’a pas pu téléverser le fichier",
  },
  {
    en: "Green API upload outcome is unknown: no message ID. Check WhatsApp before retrying.",
    ar: "نتيجة الرفع عبر Green API غير معروفة: لا يوجد معرّف رسالة. تحقق من واتساب قبل إعادة المحاولة.",
    fr: "Le résultat de l’envoi Green API est inconnu : aucun identifiant de message. Vérifiez WhatsApp avant de réessayer.",
  },
  {
    en: "The main WhatsApp instance is not enabled.",
    ar: "مثيل واتساب الرئيسي غير مفعّل.",
    fr: "L’instance WhatsApp principale n’est pas activée.",
  },
  {
    en: "Approval group or message is invalid.",
    ar: "مجموعة الموافقة أو الرسالة غير صالحة.",
    fr: "Le groupe ou le message d’approbation n’est pas valide.",
  },
  {
    en: "Network outcome unknown; check WhatsApp before creating another request.",
    ar: "نتيجة الشبكة غير معروفة؛ تحقق من واتساب قبل إنشاء طلب آخر.",
    fr: "Résultat réseau inconnu ; vérifiez WhatsApp avant de créer une autre demande.",
  },
  {
    en: "WhatsApp rejected the request (HTTP ${response.status}).",
    ar: "رفض واتساب الطلب (HTTP {{0}}).",
    fr: "WhatsApp a refusé la demande (HTTP {{0}}).",
  },
  {
    en: "WhatsApp accepted the request but its message ID is unavailable.",
    ar: "قبل واتساب الطلب لكن معرّف رسالته غير متاح.",
    fr: "WhatsApp a accepté la demande mais son identifiant de message est indisponible.",
  },
];
