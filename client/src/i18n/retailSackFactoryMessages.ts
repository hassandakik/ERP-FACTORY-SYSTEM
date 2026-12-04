import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackFactoryMessages: readonly Phase3SharedUiEntry[] = [
  { en: "Commercial return against", ar: "مرتجع تجاري مقابل", fr: "Retour commercial sur" },
  {
    en: "This return requires unrestricted financial access in both companies",
    ar: "يتطلب هذا المرتجع صلاحيات مالية غير مقيّدة في الشركتين",
    fr: "Ce retour exige un accès financier sans restriction dans les deux sociétés",
  },
  {
    en: "Commercial return does not belong to this Retail correction",
    ar: "لا ينتمي المرتجع التجاري إلى تصحيح التجزئة هذا",
    fr: "Le retour commercial ne relève pas de cette correction de vente au détail",
  },
  {
    en: "The Factory and Retail companies both require financial authority for a commercial return",
    ar: "يتطلب المرتجع التجاري صلاحية مالية في شركتي المصنع والتجزئة",
    fr: "Les sociétés usine et de vente au détail doivent toutes deux autoriser financièrement le retour commercial",
  },
  {
    en: "The signed Factory invoice revision changed",
    ar: "تغيّرت النسخة الموقّعة من فاتورة المصنع",
    fr: "La version signée de la facture usine a changé",
  },
  {
    en: "This truck already has a different commercial return",
    ar: "توجد لهذه الشاحنة عملية إرجاع تجاري أخرى",
    fr: "Ce camion fait déjà l’objet d’un autre retour commercial",
  },
  {
    en: "The reviewed customer credit changed",
    ar: "تغيّر المبلغ الدائن للعميل بعد مراجعته",
    fr: "Le crédit client vérifié a changé",
  },
  {
    en: "The combined invoice does not contain this truck's signed customer amount",
    ar: "لا تتضمن الفاتورة المجمّعة مبلغ العميل الموقّع لهذه الشاحنة",
    fr: "La facture groupée ne contient pas le montant client signé de ce camion",
  },
  {
    en: "The Factory credit requires an open current accounting date and return reason",
    ar: "يتطلب إشعار المصنع الدائن تاريخاً محاسبياً حالياً في فترة مفتوحة وسبباً للإرجاع",
    fr: "L’avoir usine exige une date comptable courante ouverte et un motif de retour",
  },
  {
    en: "Original combined invoice sales recognition does not reconcile",
    ar: "لا تتطابق قيود إثبات المبيعات للفاتورة المجمّعة الأصلية",
    fr: "La comptabilisation des ventes de la facture groupée initiale ne concorde pas",
  },
  {
    en: "The original trip's customer and commercial charge accounts changed",
    ar: "تغيّرت حسابات العميل والرسوم التجارية للرحلة الأصلية",
    fr: "Les comptes client et frais commerciaux du trajet initial ont changé",
  },
  {
    en: "No original goods-clearing line found for this truck",
    ar: "لم يُعثر على بند تسوية البضاعة الأصلي لهذه الشاحنة",
    fr: "Aucune ligne initiale de compensation des marchandises pour ce camion",
  },
  {
    en: "Customer credit differs from signed payable allocation",
    ar: "يختلف المبلغ الدائن للعميل عن توزيع المستحق الموقّع",
    fr: "Le crédit client diffère de la répartition signée de la dette",
  },
  {
    en: "An unbound commercial credit exists for this Factory truck",
    ar: "يوجد إشعار دائن تجاري غير مرتبط لشاحنة المصنع هذه",
    fr: "Un avoir commercial non rattaché existe pour ce camion de l’usine",
  },
  {
    en: "Source must be an active USD Factory company",
    ar: "يجب أن يكون المصدر شركة مصنع نشطة عملتها الدولار الأمريكي",
    fr: "La source doit être une société usine active en USD",
  },
  {
    en: "Factory customer is inactive or outside the source company",
    ar: "عميل المصنع غير نشط أو تابع لشركة أخرى",
    fr: "Le client usine est inactif ou relève d’une autre société",
  },
  {
    en: "Destination must be an active USD Retail company",
    ar: "يجب أن تكون الوجهة شركة تجزئة نشطة عملتها الدولار الأمريكي",
    fr: "La destination doit être une société de vente au détail active en USD",
  },
  {
    en: "Retail supplier is inactive or outside the receiving company",
    ar: "مورد التجزئة غير نشط أو لا يتبع لشركة الاستلام",
    fr: "Le fournisseur de vente au détail est inactif ou relève d’une autre société",
  },
  {
    en: "Factory customer mapping identity conflict",
    ar: "تعارض في هوية عميل المصنع المرتبط",
    fr: "Conflit d’identification du client usine associé",
  },
  {
    en: "Factory customer already mapped to a different Retail supplier/company",
    ar: "عميل المصنع مرتبط بالفعل بمورد تجزئة آخر أو شركة تجزئة أخرى",
    fr: "Le client usine est déjà associé à un autre fournisseur ou une autre société de vente au détail",
  },
  {
    en: "No approved Factory customer to Retail supplier mapping",
    ar: "لا يوجد ربط معتمد بين عميل المصنع ومورد التجزئة",
    fr: "Aucune association approuvée entre le client usine et le fournisseur de vente au détail",
  },
  {
    en: "Approved Factory/Retail counterparty mapping does not match",
    ar: "لا يتطابق الربط المعتمد بين طرفَي المصنع والتجزئة",
    fr: "L’association approuvée des contreparties usine et vente au détail ne concorde pas",
  },
  {
    en: "Receiving location must belong to the active Retail company",
    ar: "يجب أن يتبع موقع الاستلام لشركة التجزئة النشطة",
    fr: "Le site de réception doit appartenir à la société de vente au détail active",
  },
  {
    en: "Unrestricted Factory administrator access is required",
    ar: "يلزم توفر صلاحيات مدير مصنع غير مقيّدة",
    fr: "Les droits d’administrateur usine sans restriction sont requis",
  },
  {
    en: "Factory source changed during lookup; search again",
    ar: "تغيّر مصدر المصنع أثناء البحث. أعد البحث",
    fr: "La source usine a changé pendant la recherche. Relancez la recherche",
  },
  {
    en: "Payment evidence belongs to another posted dispatch",
    ar: "يتبع مستند الدفع لشحنة أخرى تم ترحيلها",
    fr: "Le justificatif de paiement appartient à une autre expédition comptabilisée",
  },
  {
    en: "Confirmed Factory / Retail transfer",
    ar: "تحويل مؤكّد بين المصنع والتجزئة",
    fr: "Transfert usine / vente au détail confirmé",
  },
  {
    en: "Finalize the combined Factory invoice before reserving sacks with separate order charges",
    ar: "اعتمد فاتورة المصنع المجمّعة قبل حجز أكياس لها رسوم طلب منفصلة",
    fr: "Finalisez la facture usine groupée avant de réserver des sacs assortis de frais de commande distincts",
  },
  {
    en: "Finalized order charge amounts do not match the original invoice",
    ar: "لا تتطابق رسوم الطلب النهائية مع الفاتورة الأصلية",
    fr: "Les frais de commande finalisés ne correspondent pas à la facture initiale",
  },
  {
    en: "Original order charge voucher identities changed",
    ar: "تغيّرت معرّفات سندات رسوم الطلب الأصلية",
    fr: "Les identifiants des pièces de frais de commande initiales ont changé",
  },
  {
    en: "A finalized order charge has no matching live original customer journal",
    ar: "لا يوجد قيد عميل أصلي سارٍ يطابق أحد رسوم الطلب النهائية",
    fr: "Un frais de commande finalisé n’a pas d’écriture client initiale encore en vigueur",
  },
  {
    en: "Order charge allocation trip evidence changed",
    ar: "تغيّرت مستندات الرحلة الخاصة بتوزيع رسوم الطلب",
    fr: "Les justificatifs de trajet pour la répartition des frais de commande ont changé",
  },
  {
    en: "Order charge allocation does not cover the full signed bale population",
    ar: "لا يغطي توزيع رسوم الطلب جميع البالات الموقّع عليها",
    fr: "La répartition des frais de commande ne couvre pas toutes les balles signées",
  },
  {
    en: "Bale not found in signed order charge allocation",
    ar: "لم يُعثر على البالة ضمن توزيع رسوم الطلب الموقّع",
    fr: "Balle introuvable dans la répartition signée des frais de commande",
  },
  {
    en: "The combined invoice already has a commercial credit for this truck",
    ar: "تتضمن الفاتورة المجمّعة إشعاراً دائناً تجارياً لهذه الشاحنة بالفعل",
    fr: "La facture groupée comporte déjà un avoir commercial pour ce camion",
  },
  {
    en: "Unsupported or invalid Factory dispatch source",
    ar: "مصدر شحنة المصنع غير مدعوم أو غير صالح",
    fr: "Source d’expédition usine non prise en charge ou non valide",
  },
  {
    en: "Bale must occur exactly once in the financially posted dispatch",
    ar: "يجب أن تظهر البالة مرة واحدة فقط في الشحنة المرحلة محاسبياً",
    fr: "La balle doit figurer une seule fois dans l’expédition comptabilisée",
  },
  {
    en: "Factory customer identity is missing",
    ar: "معرّف عميل المصنع مفقود",
    fr: "L’identifiant du client usine est manquant",
  },
  {
    en: "Factory receivable posting identity is missing or reversed",
    ar: "معرّف قيد ذمم المصنع مفقود أو القيد معكوس",
    fr: "L’identifiant de l’écriture de créance usine est manquant ou l’écriture a été contrepassée",
  },
  {
    en: "Invalid Factory posting voucher identities",
    ar: "معرّفات سندات قيود المصنع غير صالحة",
    fr: "Identifiants des pièces comptables usine non valides",
  },
  {
    en: "Actual Factory customer receivable does not reconcile to the frozen trip",
    ar: "لا تتطابق الذمة الفعلية لعميل المصنع مع بيانات الرحلة المثبّتة",
    fr: "La créance réelle sur le client usine ne concorde pas avec le trajet figé",
  },
  {
    en: "Frozen physical bale evidence is missing or ambiguous",
    ar: "مستندات البالة الفعلية المثبّتة مفقودة أو ملتبسة",
    fr: "Les justificatifs physiques figés de la balle sont manquants ou ambigus",
  },
  {
    en: "Invalid Factory sack source identity",
    ar: "معرّف مصدر كيس المصنع غير صالح",
    fr: "Identifiant source du sac usine non valide",
  },
  {
    en: "Factory sack price does not reconcile to the posted source",
    ar: "لا يتطابق سعر كيس المصنع مع المصدر المرحّل",
    fr: "Le prix du sac usine ne concorde pas avec la source comptabilisée",
  },
  {
    en: "Factory sack allocation is missing",
    ar: "توزيع كيس المصنع مفقود",
    fr: "La répartition du sac usine est manquante",
  },
  {
    en: "Factory-linked intake not found",
    ar: "لم يُعثر على سجل الاستلام المرتبط بالمصنع",
    fr: "Réception liée à l’usine introuvable",
  },
  {
    en: "Intake source identity does not reconcile",
    ar: "لا يتطابق معرّف مصدر الاستلام",
    fr: "L’identifiant source de la réception ne concorde pas",
  },
  {
    en: "Factory trip belongs to another customer",
    ar: "تتبع رحلة المصنع لعميل آخر",
    fr: "Le trajet usine appartient à un autre client",
  },
  {
    en: "Frozen physical trip membership does not reconcile",
    ar: "لا تتطابق قائمة البالات الفعلية المثبّتة للرحلة",
    fr: "La liste physique figée du trajet ne concorde pas",
  },
  {
    en: "Factory trip claim ownership or frozen identity does not reconcile",
    ar: "لا تتطابق ملكية ارتباط رحلة المصنع أو هويتها المثبّتة",
    fr: "Le titulaire du rattachement ou l’identifiant figé du trajet usine ne concorde pas",
  },
  {
    en: "Stored Factory allocation does not reconcile to frozen trip",
    ar: "لا يتطابق توزيع المصنع المحفوظ مع الرحلة المثبّتة",
    fr: "La répartition usine enregistrée ne concorde pas avec le trajet figé",
  },
  {
    en: "Reciprocal Retail reservation does not reconcile",
    ar: "لا يتطابق حجز التجزئة المقابل",
    fr: "La réservation réciproque de vente au détail ne concorde pas",
  },
  {
    en: "Duplicate Retail receipts for Factory bale",
    ar: "توجد سندات استلام تجزئة مكرّرة لبالة المصنع",
    fr: "Réceptions de vente au détail en double pour la balle usine",
  },
  {
    en: "Retail receipt identity or original payable disagrees with Factory allocation",
    ar: "تختلف هوية استلام التجزئة أو المستحق الأصلي عن توزيع المصنع",
    fr: "L’identifiant de réception ou la dette initiale de vente au détail diffère de la répartition usine",
  },
  {
    en: "Confirmed Retail payables exceed posted Factory receivable",
    ar: "تتجاوز مستحقات التجزئة المؤكدة ذمم المصنع المرحلة",
    fr: "Les dettes confirmées de vente au détail dépassent la créance usine comptabilisée",
  },
  {
    en: "Factory customer or posted dispatch source changed",
    ar: "تغيّر عميل المصنع أو مصدر الشحنة المرحلة",
    fr: "Le client usine ou la source de l’expédition comptabilisée a changé",
  },
  {
    en: "Review the allocated Factory payable before reserving this charged sack",
    ar: "راجع مستحق المصنع الموزّع قبل حجز هذا الكيس المحمّل برسوم",
    fr: "Vérifiez la dette usine répartie avant de réserver ce sac avec frais",
  },
  {
    en: "Order charge evidence changed; review the finalized order charges before reserving",
    ar: "تغيّرت مستندات رسوم الطلب. راجع الرسوم النهائية قبل الحجز",
    fr: "Le justificatif des frais de commande a changé. Vérifiez les frais définitifs avant de réserver",
  },
  {
    en: "Factory sack payable changed; review the allocation again",
    ar: "تغيّر مستحق كيس المصنع. راجع التوزيع مجدداً",
    fr: "La dette du sac usine a changé. Vérifiez à nouveau la répartition",
  },
  {
    en: "Dispatch was already exported for ERP PO import; reconcile before reserving a Retail sack",
    ar: "سبق تصدير الشحنة لاستيراد أمر شراء في النظام. طابقها قبل حجز كيس تجزئة",
    fr: "L’expédition a déjà été exportée pour importer un bon de commande ERP. Rapprochez-la avant de réserver un sac",
  },
  {
    en: "Factory sack source key already used",
    ar: "سبق استخدام مفتاح مصدر كيس المصنع",
    fr: "La clé source du sac usine a déjà été utilisée",
  },
  {
    en: "Factory counterparty mapping changed",
    ar: "تغيّر ربط الطرف المقابل في المصنع",
    fr: "L’association de la contrepartie usine a changé",
  },
  {
    en: "Reciprocal Retail reservation is missing; reconcile source claim",
    ar: "حجز التجزئة المقابل مفقود. طابق ارتباطه بالمصدر",
    fr: "La réservation réciproque de vente au détail est manquante. Rapprochez le rattachement à la source",
  },
  {
    en: "Reciprocal Retail reservation does not match source claim",
    ar: "لا يطابق حجز التجزئة المقابل الارتباط بالمصدر",
    fr: "La réservation réciproque de vente au détail ne correspond pas au rattachement à la source",
  },
  {
    en: "Retail reservation was not created",
    ar: "لم يُنشأ حجز التجزئة",
    fr: "La réservation de vente au détail n’a pas été créée",
  },
  {
    en: "Factory source claim was not created",
    ar: "لم يُنشأ الارتباط بمصدر المصنع",
    fr: "Le rattachement à la source usine n’a pas été créé",
  },
];
