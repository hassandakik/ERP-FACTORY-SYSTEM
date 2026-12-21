import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

const individualAccessTranslations = {
  title: { en: "Individual Access", ar: "الصلاحيات الفردية", fr: "Accès individuel" },
  intro: {
    en: "Turn modules, pages, tabs, actions, fields and exports on or off for this person only, whatever their role allows. Everything left on Role default follows the role.",
    ar: "فعّل أو عطّل الوحدات والصفحات والتبويبات والإجراءات والحقول والتصدير لهذا الشخص فقط، بغض النظر عما يسمح به دوره. كل ما يبقى على افتراضي الدور يتبع الدور.",
    fr: "Activez ou désactivez des modules, pages, onglets, actions, champs et exports pour cette personne uniquement, quel que soit son rôle. Tout ce qui reste sur « Par défaut du rôle » suit le rôle.",
  },
  companyNote: {
    en: "Applies to the company you are signed in to.",
    ar: "ينطبق على الشركة التي سجلت الدخول إليها.",
    fr: "S’applique à la société à laquelle vous êtes connecté.",
  },
  activeCount: { en: "active", ar: "نشطة", fr: "actifs" },
  loading: {
    en: "Loading individual access…",
    ar: "جارٍ تحميل الصلاحيات الفردية…",
    fr: "Chargement de l’accès individuel…",
  },
  loadFailed: {
    en: "Individual access could not be loaded.",
    ar: "تعذر تحميل الصلاحيات الفردية.",
    fr: "L’accès individuel n’a pas pu être chargé.",
  },
  notMember: {
    en: "This user has no role in the current company. Assign a company role first.",
    ar: "ليس لهذا المستخدم دور في الشركة الحالية. عيّن له دوراً في الشركة أولاً.",
    fr: "Cet utilisateur n’a pas de rôle dans la société actuelle. Attribuez d’abord un rôle.",
  },
  systemRole: {
    en: "Admin and Developer accounts always have full access, so individual access does not apply.",
    ar: "حسابات المسؤول والمطور لديها دائماً صلاحية كاملة، لذلك لا تنطبق الصلاحيات الفردية.",
    fr: "Les comptes Admin et Développeur ont toujours un accès complet ; l’accès individuel ne s’applique pas.",
  },
  posRole: {
    en: "POS users keep their POS access exactly as it is. Individual access does not apply to POS.",
    ar: "يحتفظ مستخدمو نقطة البيع بصلاحياتهم كما هي. لا تنطبق الصلاحيات الفردية على نقطة البيع.",
    fr: "Les utilisateurs POS conservent leur accès POS tel quel. L’accès individuel ne s’applique pas au POS.",
  },
  unknownRole: {
    en: "This role does not support individual access.",
    ar: "هذا الدور لا يدعم الصلاحيات الفردية.",
    fr: "Ce rôle ne prend pas en charge l’accès individuel.",
  },
  selfNote: {
    en: "You cannot change your own access. Ask another administrator.",
    ar: "لا يمكنك تغيير صلاحياتك بنفسك. اطلب ذلك من مسؤول آخر.",
    fr: "Vous ne pouvez pas modifier votre propre accès. Demandez à un autre administrateur.",
  },
  role: { en: "Role", ar: "الدور", fr: "Rôle" },
  search: { en: "Search permissions", ar: "ابحث في الصلاحيات", fr: "Rechercher des autorisations" },
  onlyChanged: { en: "Only individual changes", ar: "التغييرات الفردية فقط", fr: "Changements individuels uniquement" },
  typeAll: { en: "All types", ar: "كل الأنواع", fr: "Tous les types" },
  typeModule: { en: "Modules", ar: "الوحدات", fr: "Modules" },
  typePage: { en: "Pages", ar: "الصفحات", fr: "Pages" },
  typeTab: { en: "Tabs", ar: "التبويبات", fr: "Onglets" },
  typeAction: { en: "Actions", ar: "الإجراءات", fr: "Actions" },
  typeSensitive: { en: "Sensitive fields", ar: "الحقول الحساسة", fr: "Champs sensibles" },
  typeExport: { en: "Export & print", ar: "التصدير والطباعة", fr: "Export et impression" },
  choiceInherit: { en: "Role default", ar: "افتراضي الدور", fr: "Par défaut du rôle" },
  choiceAllow: { en: "Allow", ar: "سماح", fr: "Autoriser" },
  choiceDeny: { en: "Deny", ar: "منع", fr: "Refuser" },
  roleGives: { en: "Role", ar: "الدور", fr: "Rôle" },
  now: { en: "Now", ar: "الآن", fr: "Maintenant" },
  allowed: { en: "Allowed", ar: "مسموح", fr: "Autorisé" },
  denied: { en: "Denied", ar: "ممنوع", fr: "Refusé" },
  neverGranted: {
    en: "Settings, user management, company management and remote support cannot be granted individually.",
    ar: "لا يمكن منح الإعدادات وإدارة المستخدمين وإدارة الشركات والدعم عن بُعد بشكل فردي.",
    fr: "Les paramètres, la gestion des utilisateurs et des sociétés et l’assistance à distance ne peuvent pas être accordés individuellement.",
  },
  readOnlyAction: {
    en: "View Only and Create Only users cannot be granted actions.",
    ar: "لا يمكن منح الإجراءات لمستخدمي العرض فقط والإنشاء فقط.",
    fr: "Les utilisateurs Lecture seule et Création seule ne peuvent pas recevoir d’actions.",
  },
  testerSettings: {
    en: "ERP Tester can never be granted Settings.",
    ar: "لا يمكن أبداً منح الإعدادات لمختبر ERP.",
    fr: "Le testeur ERP ne peut jamais recevoir les paramètres.",
  },
  notApplied: {
    en: "Saved earlier but not applied to this role",
    ar: "محفوظ سابقاً لكنه لا ينطبق على هذا الدور",
    fr: "Enregistré auparavant mais non appliqué à ce rôle",
  },
  noMatches: { en: "No permissions match.", ar: "لا توجد صلاحيات مطابقة.", fr: "Aucune autorisation ne correspond." },
  unsaved: { en: "unsaved changes", ar: "تغييرات غير محفوظة", fr: "modifications non enregistrées" },
  reason: {
    en: "Reason (kept in the audit log)",
    ar: "السبب (يُحفظ في سجل التدقيق)",
    fr: "Motif (conservé dans le journal d’audit)",
  },
  save: { en: "Save individual access", ar: "حفظ الصلاحيات الفردية", fr: "Enregistrer l’accès individuel" },
  saving: { en: "Saving…", ar: "جارٍ الحفظ…", fr: "Enregistrement…" },
  discard: { en: "Discard changes", ar: "تجاهل التغييرات", fr: "Annuler les modifications" },
  clearAll: {
    en: "Reset all to role default",
    ar: "إعادة الكل إلى افتراضي الدور",
    fr: "Tout remettre par défaut du rôle",
  },
  savedTitle: { en: "Individual access saved", ar: "تم حفظ الصلاحيات الفردية", fr: "Accès individuel enregistré" },
  savedDescription: {
    en: "The change applies on this person's next request; open screens refresh within a minute.",
    ar: "يسري التغيير مع الطلب التالي لهذا الشخص؛ تتحدث الشاشات المفتوحة خلال دقيقة.",
    fr: "Le changement s’applique à la prochaine requête de cette personne ; les écrans ouverts se mettent à jour en moins d’une minute.",
  },
  saveFailed: {
    en: "Individual access could not be saved",
    ar: "تعذر حفظ الصلاحيات الفردية",
    fr: "L’accès individuel n’a pas pu être enregistré",
  },
  managedByType: {
    en: "Managed by custom user type",
    ar: "تتم الإدارة بواسطة نوع المستخدم المخصص",
    fr: "Géré par le type d’utilisateur personnalisé",
  },
  choiceLabel: { en: "Access for", ar: "الصلاحية لـ", fr: "Accès pour" },
} as const satisfies Record<string, Record<ApplicationLanguage, string>>;

export type IndividualAccessTranslationKey = keyof typeof individualAccessTranslations;

export function translateIndividualAccessText(
  key: IndividualAccessTranslationKey,
  language: ApplicationLanguage
): string {
  const entry = individualAccessTranslations[key];
  return entry[language] || entry.en;
}
