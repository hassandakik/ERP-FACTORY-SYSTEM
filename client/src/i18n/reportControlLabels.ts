import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
const labels = {
  en: {
    group: "Net Position group controls",
    show: "Show All",
    hide: "Hide All",
    reconcile: "Reconcile profit to Net Position",
    master: "Master bale inventory",
    search: "Search companies",
  },
  ar: {
    group: "عناصر التحكم بمجموعات صافي المركز المالي",
    show: "إظهار الكل",
    hide: "إخفاء الكل",
    reconcile: "مطابقة الأرباح مع صافي المركز المالي",
    master: "مخزون البالات الرئيسية",
    search: "البحث عن شركات",
  },
  fr: {
    group: "Commandes des groupes de la position nette",
    show: "Tout afficher",
    hide: "Tout masquer",
    reconcile: "Rapprocher le bénéfice de la position nette",
    master: "Stock des balles principales",
    search: "Rechercher des sociétés",
  },
};
export function useReportControlLabels() {
  return labels[useApplicationLanguageCode()];
}
