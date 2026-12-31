import type { Request } from "express";

type Text = Readonly<{ title: string; body: string }>;
type Notice = Readonly<Record<"en" | "ar" | "fr", Text>>;

const NOTICES = {
  notNamed: {
    en: {
      title: "Your access is not on yet",
      body: "Ask another administrator to turn it on in Settings, AI assistant. Then connect again.",
    },
    ar: {
      title: "لم يُفعَّل وصولك بعد",
      body: "اطلب من مدير آخر تفعيله من الإعدادات، مساعد الذكاء الاصطناعي. ثم أعد الربط.",
    },
    fr: {
      title: "Votre accès n’est pas encore activé",
      body: "Demandez à un autre administrateur de l’activer dans Paramètres, Assistant IA. Puis reconnectez-vous.",
    },
  },
  switchedOff: {
    en: {
      title: "The AI connection is switched off",
      body: "An administrator can switch it on in Settings, AI assistant.",
    },
    ar: {
      title: "ربط الذكاء الاصطناعي متوقف",
      body: "يمكن للمدير تشغيله من الإعدادات، مساعد الذكاء الاصطناعي.",
    },
    fr: {
      title: "La connexion IA est désactivée",
      body: "Un administrateur peut l’activer dans Paramètres, Assistant IA.",
    },
  },
} satisfies Record<string, Notice>;
export type NoticeName = keyof typeof NOTICES;

/** A small page for a person who cannot connect an assistant now, in the language of their browser. */
export function noticePage(req: Request, name: NoticeName): string {
  const language = req.acceptsLanguages("en", "ar", "fr") || "en";
  const { title, body } = NOTICES[name][language as keyof Notice];
  const direction = language === "ar" ? "rtl" : "ltr";
  return (
    `<!doctype html><html lang="${language}" dir="${direction}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>HMD SYSTEM</title></head>` +
    `<body><h1>HMD SYSTEM</h1><h2>${title}</h2><p>${body}</p></body></html>`
  );
}
