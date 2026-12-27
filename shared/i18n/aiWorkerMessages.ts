/** What the AI worker's server side says to the user; part of the catalogue in serverMessages.ts. */
export const AI_WORKER_MESSAGES = {
  AI_WORKER_NOT_SET_UP: {
    en: "No AI service is set up yet. Add an AI key to use the AI worker.",
    ar: "لم تُضبط أي خدمة ذكاء اصطناعي بعد. أضف مفتاحًا لاستخدام عامل الذكاء الاصطناعي.",
    fr: "Aucun service d’IA n’est configuré. Ajoutez une clé d’IA pour utiliser l’agent IA.",
  },
  AI_WORKER_OLD_DRAFT: {
    en: "This draft was made before the AI could save its work. Reject it and give the job again.",
    ar: "أُنشئت هذه المسودة قبل أن يتمكن الذكاء الاصطناعي من حفظ عمله. ارفضها وأعد طلب المهمة.",
    fr: "Ce brouillon date d’avant que l’IA puisse enregistrer son travail. Rejetez-le et redonnez la tâche.",
  },
  AI_WORKER_BUSY: {
    en: "This job is already being worked on or has ended.",
    ar: "هذه المهمة قيد التنفيذ بالفعل أو انتهت.",
    fr: "Cette tâche est déjà en cours ou terminée.",
  },
  AI_WORKER_NOT_WAITING: {
    en: "This job is no longer waiting for approval.",
    ar: "لم تعد هذه المهمة بانتظار الاعتماد.",
    fr: "Cette tâche n’attend plus d’approbation.",
  },
  AI_WORKER_NO_ANSWER: {
    en: "The AI service did not answer. Check its key and credit in the settings, then try again.",
    ar: "لم تُجب خدمة الذكاء الاصطناعي. تحقق من المفتاح والرصيد في الإعدادات ثم حاول مرة أخرى.",
    fr: "Le service d’IA n’a pas répondu. Vérifiez sa clé et son crédit dans les paramètres, puis réessayez.",
  },
  AI_WORKER_UNREADABLE: {
    en: "The AI gave an answer that could not be read. Try again.",
    ar: "أعطى الذكاء الاصطناعي إجابة تعذّرت قراءتها. حاول مرة أخرى.",
    fr: "La réponse de l’IA est illisible. Réessayez.",
  },
  AI_WORKER_TOO_LONG: {
    en: "This job is too long to do in one go. Split it into smaller jobs.",
    ar: "هذه المهمة أطول من أن تُنجز دفعة واحدة. قسّمها إلى مهام أصغر.",
    fr: "Cette tâche est trop longue pour être faite en une fois. Divisez-la en tâches plus petites.",
  },
  AI_WORKER_STEP_FAILED: {
    en: "This look-up or change could not be done.",
    ar: "تعذّر تنفيذ هذا البحث أو التغيير.",
    fr: "Cette recherche ou modification n’a pas pu être faite.",
  },
  AI_WORKER_CUT_OFF: {
    en: "This was cut off. Check whether it was saved before repeating it.",
    ar: "انقطع هذا الإجراء. تحقق مما إذا كان قد حُفظ قبل تكراره.",
    fr: "Cette action a été interrompue. Vérifiez si elle a été enregistrée avant de la refaire.",
  },
  AI_WORKER_ERP_NO_ANSWER: {
    en: "The ERP did not answer in time. Check whether this was saved before trying it again.",
    ar: "لم يُجب النظام في الوقت المحدد. تحقق مما إذا كان هذا قد حُفظ قبل المحاولة مرة أخرى.",
    fr: "L’ERP n’a pas répondu à temps. Vérifiez si ceci a été enregistré avant de réessayer.",
  },
  AI_WORKER_REFUSED: {
    en: "The ERP refused this ({status}).",
    ar: "رفض النظام هذا الإجراء ({status}).",
    fr: "L’ERP a refusé cette action ({status}).",
  },
  AI_WORKER_COSTS_HIDDEN: {
    en: "This shows cost prices, which your account may not see. Ask someone who may.",
    ar: "يعرض هذا أسعار التكلفة التي لا يُسمح لحسابك برؤيتها. اطلب ذلك من شخص مخوّل.",
    fr: "Ceci affiche des prix de revient que votre compte ne peut pas voir. Demandez à une personne autorisée.",
  },
  AI_WORKER_POST_PAYMENT: {
    en: "Post a payment of {amount}: debit {debit}, credit {credit}",
    ar: "ترحيل دفعة بمبلغ {amount}: مدين {debit}، دائن {credit}",
    fr: "Comptabiliser un paiement de {amount} : débit {debit}, crédit {credit}",
  },
  AI_WORKER_POST_RECEIPT: {
    en: "Post a receipt of {amount}: debit {debit}, credit {credit}",
    ar: "ترحيل قبض بمبلغ {amount}: مدين {debit}، دائن {credit}",
    fr: "Comptabiliser un encaissement de {amount} : débit {debit}, crédit {credit}",
  },
  AI_WORKER_POST_JOURNAL: {
    en: "Post a journal of {amount}: debit {debit}, credit {credit}",
    ar: "ترحيل قيد بمبلغ {amount}: مدين {debit}، دائن {credit}",
    fr: "Comptabiliser une écriture de {amount} : débit {debit}, crédit {credit}",
  },
  AI_WORKER_CHANGE_PRICES: {
    en: "Change selling prices. Items: {count}",
    ar: "تغيير أسعار البيع. عدد الأصناف: {count}",
    fr: "Changer les prix de vente. Articles : {count}",
  },
  AI_WORKER_ADD_STOCK: {
    en: "Add {quantity} of {item} at {location}",
    ar: "إضافة {quantity} من {item} في {location}",
    fr: "Ajouter {quantity} de {item} à {location}",
  },
  AI_WORKER_REMOVE_STOCK: {
    en: "Remove {quantity} of {item} at {location}",
    ar: "إزالة {quantity} من {item} في {location}",
    fr: "Retirer {quantity} de {item} à {location}",
  },
  AI_WORKER_IMPORT_PO: {
    en: "Import PO {poNumber} from {supplier}. Lines: {count}, total {currency} {total}",
    ar: "استيراد أمر الشراء {poNumber} من {supplier}. البنود: {count}، الإجمالي {currency} {total}",
    fr: "Importer le bon de commande {poNumber} de {supplier}. Lignes : {count}, total {currency} {total}",
  },
  AI_WORKER_CLEAR_CATEGORY: {
    en: "Take items out of their category. Items: {count}",
    ar: "إخراج الأصناف من فئتها. عدد الأصناف: {count}",
    fr: "Retirer les articles de leur catégorie. Articles : {count}",
  },
  AI_WORKER_MOVE_ITEMS: {
    en: "Put items in category {category}. Items: {count}",
    ar: "وضع الأصناف في الفئة {category}. عدد الأصناف: {count}",
    fr: "Mettre les articles dans la catégorie {category}. Articles : {count}",
  },
  AI_WORKER_REMOVE_CATEGORY: {
    en: "Switch off category {category}",
    ar: "إيقاف الفئة {category}",
    fr: "Désactiver la catégorie {category}",
  },
} as const;
