/** Refusals of Settings, AI assistant; part of the catalogue in serverMessages.ts. */
export const AI_CONNECTOR_MESSAGES = {
  AI_CONNECTOR_UNAVAILABLE: {
    en: "The AI connection is not running on this server.",
    ar: "ربط الذكاء الاصطناعي لا يعمل على هذا الخادم.",
    fr: "La connexion IA ne fonctionne pas sur ce serveur.",
  },
  AI_CONNECTOR_OWN_ACCESS: {
    en: "You cannot turn on your own access. Ask another administrator to do it.",
    ar: "لا يمكنك تفعيل وصولك بنفسك. اطلب ذلك من مدير آخر.",
    fr: "Vous ne pouvez pas activer votre propre accès. Demandez-le à un autre administrateur.",
  },
  AI_CONNECTOR_SIGN_IN_AGAIN: {
    en: "Sign out, sign in with your own password, then try again.",
    ar: "سجّل الخروج، ثم سجّل الدخول بكلمة مرورك وأعد المحاولة.",
    fr: "Déconnectez-vous, reconnectez-vous avec votre propre mot de passe, puis réessayez.",
  },
  AI_CONNECTOR_NOT_EVERY_COMPANY: {
    en: "The connection covers every company. An administrator of all companies must switch it on.",
    ar: "يشمل هذا الربط جميع الشركات. يجب أن يشغّله مدير في جميع الشركات.",
    fr: "La connexion couvre toutes les sociétés. Un administrateur de toutes les sociétés doit l’activer.",
  },
  AI_CONNECTOR_NOT_YOUR_COMPANIES: {
    en: "This person works in a company where you are not an administrator. An administrator of all their companies must do this.",
    ar: "يعمل هذا الشخص في شركة لست مديرًا فيها. يجب أن يقوم بذلك مدير في جميع شركاته.",
    fr: "Cette personne travaille dans une société où vous n’êtes pas administrateur. Un administrateur de toutes ses sociétés doit le faire.",
  },
} as const;
