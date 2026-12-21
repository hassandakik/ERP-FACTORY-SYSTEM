import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

const translations = {
  title: ["Custom user types", "أنواع المستخدمين المخصصة", "Types d’utilisateurs personnalisés"],
  introduction: [
    "Share permissions across Normal Users in this company. Each person can have one type. App, location and factory page restrictions still apply.",
    "شارك الصلاحيات بين المستخدمين العاديين في هذه الشركة. لكل شخص نوع واحد. تبقى قيود التطبيق والموقع وصفحات المصنع سارية.",
    "Partagez les permissions des utilisateurs normaux dans cette société. Chaque personne peut avoir un type. Les restrictions d’application, de site et de pages d’usine restent applicables.",
  ],
  loading: ["Loading user types…", "جارٍ تحميل أنواع المستخدمين…", "Chargement des types…"],
  retry: ["Retry loading types", "إعادة محاولة التحميل", "Réessayer le chargement"],
  users: ["users", "مستخدمون", "utilisateurs"],
  permissions: ["Permissions", "الصلاحيات", "Permissions"],
  pageAccess: ["Pages, modules and tabs", "الصفحات والوحدات والتبويبات", "Pages, modules et onglets"],
  actionAccess: ["Actions, costs and exports", "الإجراءات والتكاليف والتصدير", "Actions, coûts et exports"],
  edit: ["Edit", "تعديل", "Modifier"],
  create: ["Create user type", "إنشاء نوع مستخدم", "Créer un type"],
  warning: [
    "Saving signs affected users out of this company. Unchecked permissions in this list are denied. Other restrictions remain separate. Removing a user restores their previous role and individual permissions.",
    "يؤدي الحفظ إلى تسجيل خروج المستخدمين المعنيين من هذه الشركة. تُرفض الصلاحيات غير المحددة في هذه القائمة. تبقى القيود الأخرى منفصلة. إزالة مستخدم تعيد دوره وصلاحياته الفردية السابقة.",
    "L’enregistrement déconnecte les utilisateurs concernés de cette société. Les permissions non cochées dans cette liste sont refusées. Les autres restrictions restent distinctes. Retirer un utilisateur rétablit son rôle et ses permissions individuelles antérieurs.",
  ],
  saving: ["Saving…", "جارٍ الحفظ…", "Enregistrement…"],
  save: ["Save type and assignments", "حفظ النوع والتعيينات", "Enregistrer le type et les affectations"],
  cancel: ["Cancel", "إلغاء", "Annuler"],
  delete: ["Delete unused type", "حذف النوع غير المستخدم", "Supprimer le type inutilisé"],
  deletion: ["Delete this empty user type?", "حذف نوع المستخدم الفارغ؟", "Supprimer ce type vide ?"],
  name: ["Type name", "اسم النوع", "Nom du type"],
  example: ["Warehouse team", "فريق المستودع", "Équipe d’entrepôt"],
  find: ["Find permissions", "البحث عن الصلاحيات", "Rechercher des permissions"],
  search: [
    "Search modules, pages and actions",
    "البحث في الوحدات والصفحات والإجراءات",
    "Rechercher modules, pages et actions",
  ],
  noPermissions: ["No matching permissions.", "لا توجد صلاحيات مطابقة.", "Aucune permission correspondante."],
  assigned: ["Assigned users", "المستخدمون المعينون", "Utilisateurs affectés"],
  noUsers: [
    "Add Normal Users in this company to assign them here.",
    "أضف مستخدمين عاديين في هذه الشركة لتعيينهم هنا.",
    "Ajoutez des utilisateurs normaux dans cette société pour les affecter ici.",
  ],
} as const;

export function customUserTypeText(key: keyof typeof translations, language: ApplicationLanguage) {
  return translations[key][language === "ar" ? 1 : language === "fr" ? 2 : 0];
}
