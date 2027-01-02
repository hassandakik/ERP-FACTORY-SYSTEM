/** Refusals of the Golden Coast monthly profit and container tools; part of the catalogue in serverMessages.ts. */
export const GOLDEN_COAST_MESSAGES = {
  GOLDEN_COAST_CORRECTION_ONLY: {
    en: "Monthly profit correction is available for Golden Coast only",
    ar: "تصحيح الربح الشهري متاح لشركة Golden Coast فقط",
    fr: "La correction du résultat mensuel est réservée à Golden Coast",
  },
  GOLDEN_COAST_MANUAL_CORRECTION_ONLY: {
    en: "Manual correction is available for Golden Coast only",
    ar: "التصحيح اليدوي متاح لشركة Golden Coast فقط",
    fr: "La correction manuelle est réservée à Golden Coast",
  },
  GC_PHASE11_NOT_CONFIGURED: {
    en: "Golden Coast is not configured",
    ar: "لم يتم إعداد Golden Coast",
    fr: "Golden Coast n’est pas configurée",
  },
  GC_OFFLOAD_STOCK_HELD_BY_POSTED_SALES: {
    en: "This offload cannot be reversed yet. POS sales of its stock could not be made optional ({count}) because their period is closed or their month's profit split is final, and the stock they sold is not there to take back. Reopen that period, or delete those sales, then reverse the offload.",
    ar: "لا يمكن عكس هذا التفريغ الآن. تعذّر جعل عمليات بيع من نقطة البيع لبضاعته اختيارية ({count}) لأن فترتها مغلقة أو لأن توزيع أرباح شهرها نهائي، والبضاعة التي باعتها غير موجودة لاستردادها. أعد فتح تلك الفترة أو احذف تلك المبيعات، ثم اعكس التفريغ.",
    fr: "Ce déchargement ne peut pas encore être contrepassé. Des ventes au point de vente de son stock n’ont pas pu devenir facultatives ({count}) parce que leur période est clôturée ou que le partage du résultat de leur mois est définitif, et le stock qu’elles ont vendu n’est plus là pour être repris. Rouvrez cette période, ou supprimez ces ventes, puis contrepassez le déchargement.",
  },
};
