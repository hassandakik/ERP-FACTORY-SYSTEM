import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

// Factory interface text that reached main on 2026-12-01 and 2026-12-02 after the catch-up catalog
// merged: document price comparison, bale product prices, pressing scans and their offline queue,
// loading dispatch, master bales, sheets and sacks, customer destination prices, the stock query
// workspace and the FX agent settlement messages the Factory API returns.
export const mainCatchUpTranslationsPart6: readonly Phase3SharedUiEntry[] = [
  // Document price comparison
  { en: "Comparison filters", ar: "عوامل تصفية المقارنة", fr: "Filtres de comparaison" },
  { en: "Item / article / category", ar: "الصنف / المادة / الفئة", fr: "Article / référence / catégorie" },
  {
    en: "Search item / article / category",
    ar: "ابحث عن صنف / مادة / فئة",
    fr: "Rechercher un article / une référence / une catégorie",
  },
  { en: "Clear all filters", ar: "مسح جميع عوامل التصفية", fr: "Effacer tous les filtres" },
  { en: "Document order", ar: "ترتيب المستند", fr: "Ordre du document" },
  { en: "Document price", ar: "سعر المستند", fr: "Prix du document" },
  { en: "Document value", ar: "قيمة المستند", fr: "Valeur du document" },
  { en: "Gain / shortfall", ar: "الربح / العجز", fr: "Gain / manque à gagner" },
  { en: "Difference / bale", ar: "الفرق / البالة", fr: "Écart / balle" },
  {
    en: "Open price comparison in a new tab",
    ar: "فتح مقارنة الأسعار في علامة تبويب جديدة",
    fr: "Ouvrir la comparaison des prix dans un nouvel onglet",
  },
  { en: "Loading comparison…", ar: "جارٍ تحميل المقارنة…", fr: "Chargement de la comparaison…" },
  {
    en: "Unable to load comparison settings",
    ar: "تعذّر تحميل إعدادات المقارنة",
    fr: "Impossible de charger les paramètres de comparaison",
  },
  { en: "Price comparison unavailable", ar: "مقارنة الأسعار غير متاحة", fr: "Comparaison des prix indisponible" },
  { en: "Unable to load comparison", ar: "تعذّر تحميل المقارنة", fr: "Impossible de charger la comparaison" },
  { en: "No comparison data", ar: "لا توجد بيانات للمقارنة", fr: "Aucune donnée de comparaison" },
  { en: "Compared at (UTC)", ar: "وقت المقارنة (UTC)", fr: "Comparé le (UTC)" },
  { en: "Basis", ar: "الأساس", fr: "Base" },
  { en: "Coverage", ar: "التغطية", fr: "Couverture" },
  { en: "Price comparison details", ar: "تفاصيل مقارنة الأسعار", fr: "Détail de la comparaison des prix" },
  {
    en: "No lines match these filters.",
    ar: "لا توجد أسطر تطابق عوامل التصفية هذه.",
    fr: "Aucune ligne ne correspond à ces filtres.",
  },
  { en: "Selling Value (matched)", ar: "قيمة البيع (المطابقة)", fr: "Valeur de vente (rapprochée)" },
  { en: "Gain / shortfall (matched)", ar: "الربح / العجز (المطابق)", fr: "Gain / manque à gagner (rapproché)" },
  { en: "Document / bale ($)", ar: "المستند / البالة ($)", fr: "Document / balle ($)" },
  { en: "Current / bale ($)", ar: "الحالي / البالة ($)", fr: "Actuel / balle ($)" },
  { en: "Document value ($)", ar: "قيمة المستند ($)", fr: "Valeur du document ($)" },
  { en: "Current value ($)", ar: "القيمة الحالية ($)", fr: "Valeur actuelle ($)" },
  { en: "Gain / shortfall ($)", ar: "الربح / العجز ($)", fr: "Gain / manque à gagner ($)" },
  { en: "Difference / bale ($)", ar: "الفرق / البالة ($)", fr: "Écart / balle ($)" },
  { en: "Difference (%)", ar: "الفرق (%)", fr: "Écart (%)" },
  { en: "Catalogue kg / bale", ar: "كغ الكتالوج / البالة", fr: "Kg catalogue / balle" },
  { en: "Catalogue total kg", ar: "إجمالي كغ الكتالوج", fr: "Total kg catalogue" },
  { en: "Outcome", ar: "النتيجة", fr: "Résultat" },
  { en: "Activity", ar: "النشاط", fr: "Activité" },
  { en: "Sort", ar: "الفرز", fr: "Tri" },
  {
    en: "Unable to load comparison data (HTTP ${response.status}).",
    ar: "تعذّر تحميل بيانات المقارنة (HTTP {{0}}).",
    fr: "Impossible de charger les données de comparaison (HTTP {{0}}).",
  },
  {
    en: "Comparison request timed out. Refresh prices to retry.",
    ar: "انتهت مهلة طلب المقارنة. حدّث الأسعار لإعادة المحاولة.",
    fr: "La demande de comparaison a expiré. Actualisez les prix pour réessayer.",
  },
  {
    en: "Comparison request was interrupted. Refresh prices to retry.",
    ar: "توقف طلب المقارنة. حدّث الأسعار لإعادة المحاولة.",
    fr: "La demande de comparaison a été interrompue. Actualisez les prix pour réessayer.",
  },
  {
    en: "Comparison data does not match the selected company or document.",
    ar: "بيانات المقارنة لا تطابق الشركة أو المستند المحدد.",
    fr: "Les données de comparaison ne correspondent pas à la société ou au document sélectionné.",
  },

  // Bale products and prices
  {
    en: "Enter a non-negative price with up to two decimals.",
    ar: "أدخل سعرًا غير سالب بحد أقصى منزلتين عشريتين.",
    fr: "Saisissez un prix positif ou nul avec au plus deux décimales.",
  },
  {
    en: "This price is still saving",
    ar: "لا يزال هذا السعر قيد الحفظ",
    fr: "Ce prix est encore en cours d’enregistrement",
  },
  {
    en: "Retry this cell when its save finishes.",
    ar: "أعد محاولة هذه الخلية عند انتهاء حفظها.",
    fr: "Réessayez cette cellule une fois son enregistrement terminé.",
  },
  { en: "Price not saved: ${current.name}", ar: "لم يُحفظ السعر: {{0}}", fr: "Prix non enregistré : {{0}}" },
  { en: "Label color updated", ar: "تم تحديث لون الملصق", fr: "Couleur de l’étiquette mise à jour" },

  // Production reports, KPIs and access states
  {
    en: "Factory access could not be loaded",
    ar: "تعذّر تحميل صلاحيات المصنع",
    fr: "Impossible de charger l’accès à l’usine",
  },
  {
    en: "Loading monthly production...",
    ar: "جارٍ تحميل الإنتاج الشهري...",
    fr: "Chargement de la production mensuelle...",
  },
  { en: "Loading sheets and sacks...", ar: "جارٍ تحميل الأوراق والأكياس...", fr: "Chargement des feuilles et sacs..." },
  {
    en: "Unable to preload monthly production",
    ar: "تعذّر التحميل المسبق للإنتاج الشهري",
    fr: "Impossible de précharger la production mensuelle",
  },
  {
    en: "Unable to preload sheets and sacks",
    ar: "تعذّر التحميل المسبق للأوراق والأكياس",
    fr: "Impossible de précharger les feuilles et sacs",
  },
  { en: "Loading Factory access", ar: "جارٍ تحميل صلاحيات المصنع", fr: "Chargement de l’accès à l’usine" },
  {
    en: "Factory settings could not be loaded",
    ar: "تعذّر تحميل إعدادات المصنع",
    fr: "Impossible de charger les paramètres de l’usine",
  },
  { en: "Loading Factory settings", ar: "جارٍ تحميل إعدادات المصنع", fr: "Chargement des paramètres de l’usine" },
  {
    en: "Failed to load Factory settings",
    ar: "فشل تحميل إعدادات المصنع",
    fr: "Échec du chargement des paramètres de l’usine",
  },

  // Containers, statements and stock query
  { en: "Loading factory containers…", ar: "جارٍ تحميل حاويات المصنع…", fr: "Chargement des conteneurs de l’usine…" },
  {
    en: "Could not load factory containers",
    ar: "تعذّر تحميل حاويات المصنع",
    fr: "Impossible de charger les conteneurs de l’usine",
  },
  { en: "Container suppliers", ar: "موردو الحاويات", fr: "Fournisseurs des conteneurs" },
  {
    en: "Could not load the customer statement",
    ar: "تعذّر تحميل كشف العميل",
    fr: "Impossible de charger le relevé client",
  },
  { en: "Loading customer statement…", ar: "جارٍ تحميل كشف العميل…", fr: "Chargement du relevé client…" },
  { en: "No open containers", ar: "لا توجد حاويات مفتوحة", fr: "Aucun conteneur ouvert" },
  { en: "Stock Query – Factory", ar: "استعلام المخزون – المصنع", fr: "Requête de stock – Usine" },
  { en: "Stock query filters", ar: "عوامل تصفية استعلام المخزون", fr: "Filtres de la requête de stock" },
  { en: "All containers", ar: "جميع الحاويات", fr: "Tous les conteneurs" },
  {
    en: "Unable to load factory stock and sales",
    ar: "تعذّر تحميل مخزون المصنع ومبيعاته",
    fr: "Impossible de charger le stock et les ventes de l’usine",
  },

  // Customer destination prices
  {
    en: "Enter a valid destination (up to 120 characters)",
    ar: "أدخل وجهة صالحة (حتى 120 حرفًا)",
    fr: "Saisissez une destination valide (120 caractères maximum)",
  },
  {
    en: "Failed to save destination prices",
    ar: "فشل حفظ أسعار الوجهة",
    fr: "Échec de l’enregistrement des prix de destination",
  },
  {
    en: "Price removed from selected destination",
    ar: "تمت إزالة السعر من الوجهة المحددة",
    fr: "Prix retiré de la destination sélectionnée",
  },
  {
    en: "Failed to remove destination price",
    ar: "فشل إزالة سعر الوجهة",
    fr: "Échec de la suppression du prix de destination",
  },
  {
    en: "Failed to load customer price destinations",
    ar: "فشل تحميل وجهات أسعار العميل",
    fr: "Échec du chargement des destinations tarifaires du client",
  },
  {
    en: "Failed to load destination agreed prices",
    ar: "فشل تحميل الأسعار المتفق عليها للوجهة",
    fr: "Échec du chargement des prix convenus de la destination",
  },
  {
    en: "Failed to download price-list template",
    ar: "فشل تنزيل قالب قائمة الأسعار",
    fr: "Échec du téléchargement du modèle de liste de prix",
  },
  {
    en: "Enter a valid positive price for ${articleCode}",
    ar: "أدخل سعرًا موجبًا صالحًا لـ {{0}}",
    fr: "Saisissez un prix positif valide pour {{0}}",
  },
  {
    en: "Enter a valid positive new price",
    ar: "أدخل سعرًا جديدًا موجبًا صالحًا",
    fr: "Saisissez un nouveau prix positif valide",
  },
  { en: "Enter a destination", ar: "أدخل وجهة", fr: "Saisissez une destination" },
  { en: "e.g. L'SHI, MALI, KINSHASA", ar: "مثال: L'SHI، MALI، KINSHASA", fr: "ex. L'SHI, MALI, KINSHASA" },

  // Loading dispatch
  { en: "Dispatch created", ar: "تم إنشاء الإرسالية", fr: "Expédition créée" },
  { en: "Trip #", ar: "الرحلة رقم", fr: "Voyage n°" },
  { en: "Could not create dispatch", ar: "تعذّر إنشاء الإرسالية", fr: "Impossible de créer l’expédition" },
  { en: "Dispatch details saved", ar: "تم حفظ تفاصيل الإرسالية", fr: "Détails de l’expédition enregistrés" },
  { en: "Could not save changes", ar: "تعذّر حفظ التغييرات", fr: "Impossible d’enregistrer les modifications" },
  { en: "Could not delete dispatch", ar: "تعذّر حذف الإرسالية", fr: "Impossible de supprimer l’expédition" },
  { en: "Choose a dispatch to edit", ar: "اختر إرسالية لتعديلها", fr: "Choisissez une expédition à modifier" },
  {
    en: "Only an open dispatch can be deleted",
    ar: "يمكن حذف الإرسالية المفتوحة فقط",
    fr: "Seule une expédition ouverte peut être supprimée",
  },
  { en: "Export Excel (Full Report)", ar: "تصدير Excel (التقرير الكامل)", fr: "Exporter Excel (rapport complet)" },
  { en: "Export PDF (Full Report)", ar: "تصدير PDF (التقرير الكامل)", fr: "Exporter PDF (rapport complet)" },
  {
    en: "The loading report contains text that the PDF fonts cannot render. Open the printable report to see the original text.",
    ar: "يحتوي تقرير التحميل على نص لا تستطيع خطوط PDF عرضه. افتح التقرير القابل للطباعة لرؤية النص الأصلي.",
    fr: "Le rapport de chargement contient du texte que les polices PDF ne peuvent pas afficher. Ouvrez le rapport imprimable pour voir le texte d’origine.",
  },

  // Master bales, sheets and sacks, REF SAC
  {
    en: "Could not load factory products and locations",
    ar: "تعذّر تحميل منتجات المصنع ومواقعه",
    fr: "Impossible de charger les produits et emplacements de l’usine",
  },
  {
    en: "Could not load master bales",
    ar: "تعذّر تحميل البالات الرئيسية",
    fr: "Impossible de charger les balles mères",
  },
  { en: "Original kg", ar: "الكغ الأصلي", fr: "Kg d’origine" },
  { en: "Allocated kg", ar: "الكغ المخصص", fr: "Kg alloués" },
  { en: "Sacks", ar: "الأكياس", fr: "Sacs" },
  { en: "Add Master Bale", ar: "إضافة بالة رئيسية", fr: "Ajouter une balle mère" },
  { en: "Edit details", ar: "تعديل التفاصيل", fr: "Modifier les détails" },
  {
    en: "Could not load sheets and sacks for the item filter",
    ar: "تعذّر تحميل الأوراق والأكياس لعامل تصفية الصنف",
    fr: "Impossible de charger les feuilles et sacs pour le filtre d’article",
  },
  { en: "Loading movements…", ar: "جارٍ تحميل الحركات…", fr: "Chargement des mouvements…" },
  { en: "Loading editor...", ar: "جارٍ تحميل المحرر...", fr: "Chargement de l’éditeur..." },
  {
    en: "Could not load sheets and sacks",
    ar: "تعذّر تحميل الأوراق والأكياس",
    fr: "Impossible de charger les feuilles et sacs",
  },
  { en: "Loading sheets and sacks…", ar: "جارٍ تحميل الأوراق والأكياس…", fr: "Chargement des feuilles et sacs…" },
  { en: "Could not load movement records", ar: "تعذّر تحميل سجلات الحركة", fr: "Impossible de charger les mouvements" },
  { en: "Loading movement records…", ar: "جارٍ تحميل سجلات الحركة…", fr: "Chargement des mouvements…" },
  { en: "# / Pack", ar: "العدد / الحزمة", fr: "Nb / paquet" },
  { en: "Add REF SACs", ar: "إضافة REF SAC", fr: "Ajouter des REF SAC" },
  { en: "Add Sack", ar: "إضافة كيس", fr: "Ajouter un sac" },
  { en: "Sale / date", ar: "البيع / التاريخ", fr: "Vente / date" },

  // Pressing scans
  { en: "Pressing Overview", ar: "نظرة عامة على الكبس", fr: "Vue d’ensemble du pressage" },
  {
    en: "All confirmed scans (including admin)",
    ar: "جميع المسوح المؤكدة (بما فيها المسؤول)",
    fr: "Tous les scans confirmés (y compris l’administrateur)",
  },
  {
    en: "Unable to load scan totals",
    ar: "تعذّر تحميل إجماليات المسح",
    fr: "Impossible de charger les totaux de scan",
  },
  { en: "Updating totals…", ar: "جارٍ تحديث الإجماليات…", fr: "Mise à jour des totaux…" },
  { en: "Scanned Items", ar: "الأصناف الممسوحة", fr: "Articles scannés" },
  { en: "Pressing scans exported", ar: "تم تصدير مسوح الكبس", fr: "Scans de pressage exportés" },
  {
    en: "Excel includes every matching page.",
    ar: "يتضمن ملف Excel كل الصفحات المطابقة.",
    fr: "Le fichier Excel inclut toutes les pages correspondantes.",
  },
  { en: "Pressing Scan", ar: "مسح الكبس", fr: "Scan de pressage" },
  { en: "Checking pressing access…", ar: "جارٍ التحقق من صلاحية الكبس…", fr: "Vérification de l’accès au pressage…" },
  { en: "Recorded by logged-in user", ar: "مسجّل بواسطة المستخدم الحالي", fr: "Enregistré par l’utilisateur connecté" },
  { en: "Retry access setup", ar: "إعادة محاولة إعداد الصلاحية", fr: "Réessayer la configuration de l’accès" },
  { en: "Unable to open pressing scan", ar: "تعذّر فتح مسح الكبس", fr: "Impossible d’ouvrir le scan de pressage" },
  { en: "Item scanned", ar: "تم مسح الصنف", fr: "Article scanné" },
  { en: "Scan not accepted", ar: "لم يُقبل المسح", fr: "Scan non accepté" },
  {
    en: "Pressing access is not available for this user",
    ar: "صلاحية الكبس غير متاحة لهذا المستخدم",
    fr: "L’accès au pressage n’est pas disponible pour cet utilisateur",
  },
  {
    en: "Could not load pressing scans",
    ar: "تعذّر تحميل مسوح الكبس",
    fr: "Impossible de charger les scans de pressage",
  },
  {
    en: "Could not load pressing filter options",
    ar: "تعذّر تحميل خيارات تصفية الكبس",
    fr: "Impossible de charger les options de filtre du pressage",
  },
  { en: "Offline queue unavailable", ar: "قائمة الانتظار دون اتصال غير متاحة", fr: "File hors ligne indisponible" },
  {
    en: "Saved scans paused: reconnect as the original company and operator.",
    ar: "تم إيقاف المسوح المحفوظة مؤقتًا: أعد الاتصال بالشركة والمشغّل الأصليين.",
    fr: "Scans enregistrés en pause : reconnectez-vous avec la société et l’opérateur d’origine.",
  },
  {
    en: "Could not sync saved pressing scans",
    ar: "تعذّرت مزامنة مسوح الكبس المحفوظة",
    fr: "Impossible de synchroniser les scans de pressage enregistrés",
  },
  {
    en: "No authenticated pressing operator or active scanner. Nothing was submitted.",
    ar: "لا يوجد مشغّل كبس مصادق عليه أو ماسح نشط. لم يتم إرسال أي شيء.",
    fr: "Aucun opérateur de pressage authentifié ni scanner actif. Rien n’a été envoyé.",
  },
  {
    en: "This barcode already has a pending scan saved on this device. It will not be counted twice.",
    ar: "يوجد لهذا الباركود مسح معلّق محفوظ على هذا الجهاز. لن يُحتسب مرتين.",
    fr: "Ce code-barres a déjà un scan en attente enregistré sur cet appareil. Il ne sera pas compté deux fois.",
  },
  {
    en: "Scan stored but not submitted. Confirm the original operator and company session.",
    ar: "تم حفظ المسح دون إرساله. تأكد من جلسة المشغّل والشركة الأصليين.",
    fr: "Scan enregistré mais non envoyé. Confirmez la session de l’opérateur et de la société d’origine.",
  },
  { en: "Could not save barcode", ar: "تعذّر حفظ الباركود", fr: "Impossible d’enregistrer le code-barres" },
  {
    en: "Saved pressing request disappeared. No new request was submitted.",
    ar: "اختفى طلب الكبس المحفوظ. لم يتم إرسال طلب جديد.",
    fr: "La demande de pressage enregistrée a disparu. Aucune nouvelle demande n’a été envoyée.",
  },

  // FX agent settlement messages returned by the Factory API
  {
    en: "EUR payment amount is too small",
    ar: "مبلغ الدفع باليورو صغير جدًا",
    fr: "Le montant du paiement en EUR est trop faible",
  },
  {
    en: "Optional EUR FX payment draft is no longer eligible to finalize",
    ar: "لم تعد مسودة الدفع الاختيارية باليورو مؤهلة للإنهاء",
    fr: "Le brouillon facultatif de paiement en EUR n’est plus éligible à la finalisation",
  },
  {
    en: "Optional FX draft entries no longer match its EUR wallet settlement",
    ar: "لم تعد قيود المسودة الاختيارية تطابق تسوية محفظة اليورو الخاصة بها",
    fr: "Les écritures du brouillon facultatif ne correspondent plus à son règlement de portefeuille EUR",
  },
  {
    en: "Beneficiary is not active in this company",
    ar: "المستفيد غير نشط في هذه الشركة",
    fr: "Le bénéficiaire n’est pas actif dans cette société",
  },
  {
    en: "USD amount cannot be paid precisely at this rate. Adjust the USD amount or rate",
    ar: "لا يمكن دفع مبلغ الدولار بدقة بهذا السعر. عدّل مبلغ الدولار أو السعر",
    fr: "Le montant en USD ne peut pas être payé exactement à ce taux. Ajustez le montant en USD ou le taux",
  },
  {
    en: "Agent EUR historical book value is unavailable",
    ar: "القيمة الدفترية التاريخية لليورو لدى الوكيل غير متاحة",
    fr: "La valeur comptable historique des EUR de l’agent est indisponible",
  },
  {
    en: "Optional FX draft was changed during settlement",
    ar: "تم تغيير المسودة الاختيارية أثناء التسوية",
    fr: "Le brouillon facultatif a été modifié pendant le règlement",
  },
  { en: "Broker statement is unavailable", ar: "كشف الوسيط غير متاح", fr: "Le relevé du courtier est indisponible" },
  {
    en: "Excel export is unavailable offline. Reconnect and try again.",
    ar: "تصدير Excel غير متاح دون اتصال. أعد الاتصال وحاول مرة أخرى.",
    fr: "L'export Excel n'est pas disponible hors ligne. Reconnectez-vous et réessayez.",
  },
  {
    en: "The Excel export module could not load. Save any changes, refresh the page if needed, and export again.",
    ar: "تعذر تحميل وحدة تصدير Excel. احفظ أي تغييرات، وحدّث الصفحة إذا لزم الأمر، ثم صدّر مرة أخرى.",
    fr: "Le module d'export Excel n'a pas pu se charger. Enregistrez vos modifications, actualisez la page si nécessaire, puis exportez à nouveau.",
  },
  // Performance audit Phase 6: accessible filter labels and actionable loading failures.
  { en: "Filter by action", ar: "تصفية حسب الإجراء", fr: "Filtrer par action" },
  { en: "Filter by module", ar: "تصفية حسب الوحدة", fr: "Filtrer par module" },
  {
    en: "Could not load current group bales. Try again.",
    ar: "تعذّر تحميل بالات المجموعة الحالية. حاول مجددًا.",
    fr: "Impossible de charger les balles du groupe actuel. Réessayez.",
  },
  {
    en: "The complete filtered daybook could not be exported.",
    ar: "تعذّر تصدير دفتر اليومية بالكامل وفق عوامل التصفية.",
    fr: "Impossible d’exporter l’intégralité du journal filtré.",
  },
  {
    en: "Invalid daybook filter options",
    ar: "خيارات تصفية دفتر اليومية غير صالحة",
    fr: "Options de filtrage du journal non valides",
  },
  {
    en: "Stock entry history page ${page} failed: ${response.status}",
    ar: "فشل تحميل صفحة سجل إدخال المخزون ${page}: ${response.status}",
    fr: "Échec du chargement de la page ${page} de l’historique d’entrée en stock : ${response.status}",
  },
  {
    en: "Invalid stock entry history response for page ${page}",
    ar: "استجابة غير صالحة للصفحة ${page} من سجل إدخال المخزون",
    fr: "Réponse non valide de l’historique d’entrée en stock pour la page ${page}",
  },
  {
    en: "Invalid history group labels",
    ar: "تسميات مجموعة السجل غير صالحة",
    fr: "Libellés de groupe d’historique non valides",
  },
];
