import type { Phase7BackendMessagesEntry } from "./backendMessagesPhase7TranslationTypes";

export const backendMessagesPhase7TranslationsPart9: readonly Phase7BackendMessagesEntry[] = [
  {
    en: "Voucher created: ${edited.type} of $${Math.max(...edited.entries.map((e) => e.debit || e.credit))} on ${edited.date}",
    ar: "تم إنشاء السند: {0} بقيمة ${1} بتاريخ {2}",
    fr: "Pièce créée : {0} de ${1} le {2}",
  },
  {
    en: "Voucher creation failed: ${getErrorDetails(err).message}",
    ar: "فشل إنشاء السند: {0}",
    fr: "Échec de la création de la pièce : {0}",
  },
  {
    en: "Stock transfer failed: ${getErrorDetails(err).message}",
    ar: "فشل تحويل المخزون: {0}",
    fr: "Échec du transfert de stock : {0}",
  },
  {
    en: "This draft is incomplete (missing a resolved source/destination location or item quantities), so I didn't submit it. Please provide the exact source location, destination location, and item(s)/quantities.",
    ar: "هذه المسودة غير مكتملة (لم يُحدَّد موقع المصدر أو الوجهة أو كميات الأصناف)، لذلك لم أرسلها. يرجى تحديد موقع المصدر وموقع الوجهة والأصناف وكمياتها بدقة.",
    fr: "Ce brouillon est incomplet (emplacement source ou destination non résolu, ou quantités manquantes), je ne l’ai donc pas envoyé. Veuillez préciser les emplacements source et destination ainsi que les articles et leurs quantités.",
  },
  {
    en: "This location is not assigned to you",
    ar: "هذا الموقع غير مخصص لك",
    fr: "Cet emplacement ne vous est pas attribué",
  },
  {
    en: "Invalid cash ledger account",
    ar: "حساب النقد في دفتر الأستاذ غير صالح",
    fr: "Compte de trésorerie du grand livre invalide",
  },
  {
    en: "Invalid company selected",
    ar: "الشركة المحددة غير صالحة",
    fr: "La société sélectionnée est invalide",
  },
  {
    en: "No access to the requested company",
    ar: "ليس لديك صلاحية الوصول إلى الشركة المطلوبة",
    fr: "Vous n’avez pas accès à la société demandée",
  },
  {
    en: "${containerNumber} - PO ${nums[0]}",
    ar: "{0} - أمر شراء {1}",
    fr: "{0} - BC {1}",
    opaqueCaptures: true,
  },
  {
    en: "start",
    ar: "البداية",
    fr: "début",
  },
  {
    en: "today",
    ar: "اليوم",
    fr: "aujourd’hui",
  },
  {
    en: "(full history)",
    ar: "(السجل الكامل)",
    fr: "(historique complet)",
  },
  {
    en: '(${fromDate || "start"} → ${toDate || "today"})',
    ar: "({0} → {1})",
    fr: "({0} → {1})",
  },
  {
    en: "(${skipped.length} skipped)",
    ar: "(تم تخطي {0})",
    fr: "({0} ignorée(s))",
  },
  {
    en: "Unable to resolve company access",
    ar: "تعذر تحديد صلاحية الوصول إلى الشركة",
    fr: "Impossible de déterminer l’accès à l’entreprise",
  },
  {
    en: "Cross-company access requires a privileged role",
    ar: "الوصول بين الشركات يتطلب دورًا ذا صلاحيات",
    fr: "L’accès inter-entreprises requiert un rôle privilégié",
  },
  { en: "No access to this company", ar: "لا يوجد وصول إلى هذه الشركة", fr: "Aucun accès à cette entreprise" },
  {
    en: "Remote support auditing is temporarily unavailable. Control remains blocked.",
    ar: "تدقيق الدعم عن بعد غير متاح مؤقتًا. يبقى التحكم محظورًا.",
    fr: "L’audit du support à distance est temporairement indisponible. Le contrôle reste bloqué.",
  },
  {
    en: "Mouse clicks are blocked on this sensitive ERP route.",
    ar: "نقرات الفأرة محظورة في هذا المسار الحساس من النظام.",
    fr: "Les clics de souris sont bloqués sur cette route ERP sensible.",
  },
  {
    en: "Unable to manage keyboard control.",
    ar: "تعذرت إدارة التحكم بلوحة المفاتيح.",
    fr: "Impossible de gérer le contrôle du clavier.",
  },
  {
    en: "Remote support auditing is temporarily unavailable. Keyboard control remains blocked.",
    ar: "تدقيق الدعم عن بعد غير متاح مؤقتًا. يبقى التحكم بلوحة المفاتيح محظورًا.",
    fr: "L’audit du support à distance est temporairement indisponible. Le contrôle du clavier reste bloqué.",
  },
  {
    en: "Keyboard control is blocked on this sensitive ERP route.",
    ar: "التحكم بلوحة المفاتيح محظور في هذا المسار الحساس من النظام.",
    fr: "Le contrôle du clavier est bloqué sur cette route ERP sensible.",
  },
  { en: "Developer access required.", ar: "مطلوب وصول المطور.", fr: "Accès développeur requis." },
  {
    en: "Invalid remote support rollout stage.",
    ar: "مرحلة طرح الدعم عن بعد غير صالحة.",
    fr: "Étape de déploiement du support à distance invalide.",
  },
  {
    en: "Confirm your password before enabling remote support rollout.",
    ar: "أكد كلمة المرور قبل تفعيل طرح الدعم عن بعد.",
    fr: "Confirmez votre mot de passe avant d’activer le déploiement du support à distance.",
  },
  {
    en: "Remote support auditing is unavailable. Control was not enabled.",
    ar: "تدقيق الدعم عن بعد غير متاح. لم يتم تفعيل التحكم.",
    fr: "L’audit du support à distance est indisponible. Le contrôle n’a pas été activé.",
  },
  {
    en: "Frame payload is too large.",
    ar: "حجم بيانات الإطار كبير جدًا.",
    fr: "La charge utile de l’image est trop volumineuse.",
  },
  {
    en: "Frame producer is sending too quickly.",
    ar: "مصدر الإطارات يرسل بسرعة كبيرة.",
    fr: "La source d’images émet trop rapidement.",
  },
  {
    en: "Invalid watched user ID.",
    ar: "معرف المستخدم المراقب غير صالح.",
    fr: "Identifiant d’utilisateur surveillé invalide.",
  },
  {
    en: "Remote support control is not ready for use.",
    ar: "التحكم بالدعم عن بعد غير جاهز للاستخدام.",
    fr: "Le contrôle du support à distance n’est pas prêt à l’emploi.",
  },
  {
    en: "A valid company and controller are required.",
    ar: "مطلوب شركة ومتحكم صالحان.",
    fr: "Une entreprise et un contrôleur valides sont requis.",
  },
  {
    en: "Remote support control has not been enabled for rollout.",
    ar: "لم يتم تفعيل التحكم بالدعم عن بعد للطرح.",
    fr: "Le contrôle du support à distance n’a pas été activé pour le déploiement.",
  },
  {
    en: "Remote support control is limited to the internal rollout cohort.",
    ar: "التحكم بالدعم عن بعد مقتصر على مجموعة الطرح الداخلية.",
    fr: "Le contrôle du support à distance est réservé au groupe de déploiement interne.",
  },
  {
    en: "Remote support control is not enabled for this company.",
    ar: "التحكم بالدعم عن بعد غير مفعّل لهذه الشركة.",
    fr: "Le contrôle du support à distance n’est pas activé pour cette entreprise.",
  },
];
