/**
 * Server message-code catalogue (system audit 2026-12-09 item 3.2).
 *
 * An API error answers `{ code, params?, message }`: `message` stays English
 * for older clients, logs and scripts; the browser shows the text for `code`
 * in the user's language (client/src/lib/queryClientGetQueryFn.ts), and the server
 * uses the same catalogue for text that leaves the browser (WhatsApp, e-mail,
 * documents) in the recipient's language.
 *
 * Templates use `{name}` parameters (shared/i18n/messageFormat.ts). The
 * English text must stay identical to what the route sent before it had a
 * code: the client only swaps in a translation when the English it received
 * equals the catalogue's English, so a route that reuses a code with a more
 * specific message keeps its own message.
 */
import type { ApplicationLanguage } from "../applicationLanguageContract";
import { AI_CONNECTOR_MESSAGES } from "./aiConnectorMessages";
import { AI_WORKER_MESSAGES } from "./aiWorkerMessages";
import { OFFLINE_COPY_MESSAGES } from "./offlineCopyMessages";
import { GOLDEN_COAST_MESSAGES } from "./goldenCoastMessages";
import { STOCK_REPORT_MESSAGES } from "./stockReportMessages";
import { formatMessage, type MessageParams } from "./messageFormat";

type ServerMessage = Readonly<Record<ApplicationLanguage, string>>;

/** A ticket notification line followed by the shared "open the page" hint. */
function ticketNotice(en: string, ar: string, fr: string): ServerMessage {
  return {
    en: `${en} Open the ERP/Factory Ticket Management page to review.`,
    ar: `${ar} افتح صفحة إدارة التذاكر في نظام ERP/المصنع للمراجعة.`,
    fr: `${fr} Ouvrez la page Gestion des tickets de l’ERP/Usine pour le consulter.`,
  };
}

export const SERVER_MESSAGES = {
  ...AI_WORKER_MESSAGES,
  ...AI_CONNECTOR_MESSAGES,
  SYSTEM_TEMPORARILY_OFFLINE: {
    en: "Please check your internet connection.",
    ar: "يرجى التحقق من اتصالك بالإنترنت.",
    fr: "Veuillez vérifier votre connexion Internet.",
  },
  BALE_DATE_LOCKED: {
    en: "Managers need both Stock Entry tabs and can only change bales pressed and dated today.",
    ar: "يحتاج المدير إلى صلاحية تبويبَي إدخال المخزون والسجل، ويمكنه فقط تعديل تاريخ البالات المكبوسة والمؤرخة اليوم.",
    fr: "Les responsables doivent avoir accès aux deux onglets de saisie du stock et ne peuvent modifier que les balles pressées et datées du jour.",
  },
  ...OFFLINE_COPY_MESSAGES,
  ...STOCK_REPORT_MESSAGES,
  ...GOLDEN_COAST_MESSAGES,
  PARENT_COMPANY_NOT_CONFIGURED: {
    en: "No parent company configured",
    ar: "لم يتم إعداد شركة أم",
    fr: "Aucune société mère configurée",
  },
  CONTAINER_HAS_HELD_POS_SALES: {
    en: "POS sales of this container's stock are optional until it is offloaded again ({count}). Offload the container again, or post or delete those sales, before deleting it.",
    ar: "عمليات بيع من نقطة البيع لبضاعة هذه الحاوية اختيارية إلى أن تُفرَّغ من جديد ({count}). فرِّغ الحاوية من جديد، أو رحِّل تلك المبيعات أو احذفها، قبل حذف الحاوية.",
    fr: "Des ventes au point de vente du stock de ce conteneur sont facultatives jusqu’à son prochain déchargement ({count}). Déchargez de nouveau le conteneur, ou comptabilisez ou supprimez ces ventes, avant de le supprimer.",
  },
  CODE_AGENT_DISABLED: {
    en: "The code assistant is turned off on this server.",
    ar: "مساعد البرمجة متوقف على هذا الخادم.",
    fr: "L’assistant de code est désactivé sur ce serveur.",
  },
  UNEXPECTED_FAILURE: {
    en: "An unexpected error occurred. Please try again.",
    ar: "حدث خطأ غير متوقع. حاول مرة أخرى.",
    fr: "Une erreur inattendue s’est produite. Veuillez réessayer.",
  },
  REPORT_CALCULATION_FAILED: {
    en: "The report could not be calculated. Try again.",
    ar: "تعذّر حساب التقرير. حاول مرة أخرى.",
    fr: "Le rapport n’a pas pu être calculé. Réessayez.",
  },
  TARGET_BONUS_WEEKLY_REVIEW_FAILED: {
    en: "Could not process weekly Production Targets review",
    ar: "تعذّرت معالجة المراجعة الأسبوعية لأهداف الإنتاج.",
    fr: "Impossible de traiter la revue hebdomadaire des objectifs de production.",
  },
  TARGET_BONUS_REQUEST_FAILED: {
    en: "Could not complete production bonus request",
    ar: "تعذّر إكمال طلب مكافأة الإنتاج.",
    fr: "Impossible de traiter la demande de prime de production.",
  },
  CONSOLIDATION_FAILED: {
    en: "Could not calculate the intercompany report",
    ar: "تعذّر حساب التقرير بين الشركات.",
    fr: "Impossible de calculer le rapport intersociétés.",
  },
  INVENTORY_BALANCE_CHANGED: {
    en: "A stock balance changed while the repair was running. No balance was corrected. Run it again.",
    ar: "تغيّر رصيد مخزون أثناء تنفيذ الإصلاح. لم يُصحَّح أي رصيد. شغّل الإصلاح مرة أخرى.",
    fr: "Un solde de stock a changé pendant la réparation. Aucun solde n’a été corrigé. Relancez-la.",
  },
  INVENTORY_RATE_TOO_LARGE: {
    en: "The average rate of this stock balance is too large to record. The balance was not changed.",
    ar: "متوسط سعر رصيد المخزون هذا أكبر من أن يُسجَّل. لم يتغير الرصيد.",
    fr: "Le coût moyen de ce solde de stock est trop élevé pour être enregistré. Le solde n’a pas été modifié.",
  },
  STOCK_REPAIR_ROW_FAILED: {
    en: "This stock balance could not be repaired. The balance was not changed.",
    ar: "تعذّر إصلاح رصيد المخزون هذا. لم يتغير الرصيد.",
    fr: "Ce solde de stock n’a pas pu être réparé. Le solde n’a pas été modifié.",
  },
  STOCK_REPAIR_INCOMPLETE: {
    en: "Stock balances that could not be repaired: {count}. They were not changed.",
    ar: "أرصدة المخزون التي تعذّر إصلاحها: {count}. لم تتغير.",
    fr: "Soldes de stock qui n’ont pas pu être réparés : {count}. Ils n’ont pas été modifiés.",
  },
  VOUCHER_LINE_CHANGED: {
    en: "The voucher line changed. Refresh the voucher and try again.",
    ar: "تغير سطر السند. حدّث السند وحاول مرة أخرى.",
    fr: "La ligne de la pièce a changé. Actualisez la pièce et réessayez.",
  },
  RENTAL_PERIOD_RANGE_UNSUPPORTED: {
    en: "Unsupported rental period range",
    ar: "نطاق فترة الإيجار غير مدعوم.",
    fr: "La période de location demandée n’est pas prise en charge.",
  },
  RENTAL_LEDGER_AMBIGUOUS: {
    en: "Ambiguous rental ledger",
    ar: "لا يمكن تحديد سجل الإيجار بشكل فريد.",
    fr: "Impossible d’identifier un relevé de loyer unique.",
  },
  AUTH_REQUIRED: {
    en: "Unauthorized",
    ar: "يجب تسجيل الدخول للمتابعة.",
    fr: "Vous devez vous connecter pour continuer.",
  },
  NOT_AUTHENTICATED: {
    en: "Not authenticated",
    ar: "يجب تسجيل الدخول للمتابعة.",
    fr: "Vous devez vous connecter pour continuer.",
  },
  ROLE_FORBIDDEN: {
    en: "Forbidden",
    ar: "ليست لديك صلاحية لتنفيذ هذا الإجراء.",
    fr: "Vous n’avez pas l’autorisation d’effectuer cette action.",
  },
  POS_ROUTE_FORBIDDEN: {
    en: "Access denied: This resource is not available for POS users",
    ar: "تم رفض الوصول: هذه الصفحة غير متاحة لمستخدمي نقاط البيع.",
    fr: "Accès refusé : cette ressource n’est pas disponible pour les utilisateurs du point de vente.",
  },
  ADMIN_OR_OWNER_REQUIRED: {
    en: "Admin or Owner required",
    ar: "هذا الإجراء متاح للمسؤول أو المالك فقط.",
    fr: "Action réservée à l’administrateur ou au propriétaire.",
  },
  BUSINESS_ACTION_NOT_VERIFIED: {
    en: "This action is not available to Create Only users.",
    ar: "هذا الإجراء غير متاح لمستخدمي دور الإنشاء فقط.",
    fr: "Cette action n’est pas disponible pour les utilisateurs « Création uniquement ».",
  },
  REQUEST_VALIDATION_FAILED: {
    en: "Invalid request data",
    ar: "بعض البيانات المرسلة ناقصة أو غير صالحة.",
    fr: "Certaines données envoyées sont manquantes ou invalides.",
  },
  PROFORMA_NOT_FOUND: {
    en: "Proforma not found",
    ar: "لم يتم العثور على البروفرما.",
    fr: "Proforma introuvable.",
  },
  FACTORY_COMPANY_REQUIRED: {
    en: "Factory company required",
    ar: "يجب تحديد شركة المصنع.",
    fr: "Sélectionnez une société d’usine.",
  },
  INVALID_LOCATION_ID: {
    en: "Invalid location ID",
    ar: "معرّف الموقع غير صالح.",
    fr: "Identifiant d’emplacement invalide.",
  },
  STALE_DOCUMENT: {
    en: "Someone else saved this document after you opened it. Reload it to see their changes, then make your edit again.",
    ar: "قام شخص آخر بحفظ هذا المستند بعد أن فتحته. أعد تحميله لرؤية تغييراته، ثم أجرِ تعديلك مرة أخرى.",
    fr: "Quelqu’un d’autre a enregistré ce document après que vous l’avez ouvert. Rechargez-le pour voir ses modifications, puis refaites votre modification.",
  },
  STOCK_GRADE_NOT_FOUND: {
    en: "Stock grade not found",
    ar: "لم يتم العثور على درجة المخزون.",
    fr: "Qualité de stock introuvable.",
  },
  STOCK_GRADE_DEACTIVATED: {
    en: "Stock grade deactivated",
    ar: "تم تعطيل درجة المخزون.",
    fr: "Qualité de stock désactivée.",
  },
  STOCK_CATEGORY_NOT_FOUND: {
    en: "Stock category not found",
    ar: "لم يتم العثور على فئة المخزون.",
    fr: "Catégorie de stock introuvable.",
  },
  STOCK_CATEGORY_DEACTIVATED: {
    en: "Stock category deactivated",
    ar: "تم تعطيل فئة المخزون.",
    fr: "Catégorie de stock désactivée.",
  },
  // Ticket notifications sent by e-mail and WhatsApp in the recipient's language
  // (server/services/scheduler/ticketNotificationPolicy.ts ticketEventCopy).
  TICKET_NOTIFICATION_TITLE: { en: "Ticket {ticketNumber}", ar: "التذكرة {ticketNumber}", fr: "Ticket {ticketNumber}" },
  TICKET_CREATED: ticketNotice(
    "Ticket {ticketNumber} assigned to you.",
    "تم إسناد التذكرة {ticketNumber} إليك.",
    "Le ticket {ticketNumber} vous a été attribué."
  ),
  TICKET_SEEN: ticketNotice(
    "Ticket {ticketNumber} was seen.",
    "تمت مشاهدة التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a été consulté."
  ),
  TICKET_START: ticketNotice(
    "Ticket {ticketNumber} is being worked on.",
    "يجري العمل على التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} est en cours de traitement."
  ),
  TICKET_FINALIZE: ticketNotice(
    "Ticket {ticketNumber} was finalized.",
    "تم إنهاء التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a été finalisé."
  ),
  TICKET_REOPEN: ticketNotice(
    "Ticket {ticketNumber} was reopened.",
    "أُعيد فتح التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a été rouvert."
  ),
  TICKET_COMMENT: ticketNotice(
    "Ticket {ticketNumber} received a new comment.",
    "وصل تعليق جديد على التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a reçu un nouveau commentaire."
  ),
  TICKET_ATTACHMENT: ticketNotice(
    "Ticket {ticketNumber} received new evidence.",
    "وصلت أدلة جديدة إلى التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a reçu de nouvelles pièces justificatives."
  ),
  TICKET_OVERDUE: ticketNotice(
    "Ticket {ticketNumber} is overdue.",
    "التذكرة {ticketNumber} متأخرة عن موعدها.",
    "Le ticket {ticketNumber} est en retard."
  ),
  TICKET_UPDATED: ticketNotice(
    "Ticket {ticketNumber} was updated.",
    "تم تحديث التذكرة {ticketNumber}.",
    "Le ticket {ticketNumber} a été mis à jour."
  ),
} as const satisfies Record<string, ServerMessage>;

export type ServerMessageCode = keyof typeof SERVER_MESSAGES;

export interface ApiErrorBody {
  code: string;
  params?: Record<string, string | number>;
  message: string;
}

export function isServerMessageCode(code: unknown): code is ServerMessageCode {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(SERVER_MESSAGES, code);
}

/** The catalogue text for `code` in `language`, with `{name}` parameters filled in. */
export function formatServerMessage(
  code: ServerMessageCode,
  language: ApplicationLanguage,
  params?: MessageParams
): string {
  const entry: ServerMessage = SERVER_MESSAGES[code];
  return formatMessage((_key, lang) => entry[lang], code, language, params);
}

/** The JSON body of a coded API error; `message` is the English text. */
export function apiError(code: ServerMessageCode, params?: Record<string, string | number>): ApiErrorBody {
  const message = formatServerMessage(code, "en", params);
  return params ? { code, params, message } : { code, message };
}

/**
 * The text to show for an API error body in `language`: the catalogue text
 * when the body carries a known code and its English message is the
 * catalogue's English or missing, otherwise the body's own message.
 */
export function localizeApiErrorMessage(
  body: { code?: unknown; params?: unknown; message?: unknown },
  language: ApplicationLanguage
): string | null {
  const message = typeof body.message === "string" ? body.message : null;
  if (!isServerMessageCode(body.code) || (language === "en" && message !== null)) return message;
  const params =
    body.params && typeof body.params === "object" ? (body.params as Record<string, string | number>) : undefined;
  if (message !== null && message !== formatServerMessage(body.code, "en", params)) return message;
  return formatServerMessage(body.code, language, params);
}
