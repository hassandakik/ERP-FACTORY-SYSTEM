import type { Request } from "express";
import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatServerMessage } from "@shared/i18n/serverMessages";

export type NoticeName = "AI_CONNECTOR_NOT_NAMED" | "AI_CONNECTOR_SWITCHED_OFF";

/** A small page for a person who cannot connect an assistant now, in the language of their browser. */
export function noticePage(req: Request, name: NoticeName): string {
  const language = (req.acceptsLanguages("en", "ar", "fr") || "en") as ApplicationLanguage;
  const title = formatServerMessage(`${name}_TITLE`, language);
  const body = formatServerMessage(name, language);
  const direction = language === "ar" ? "rtl" : "ltr";
  return (
    `<!doctype html><html lang="${language}" dir="${direction}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>HMD SYSTEM</title></head>` +
    `<body><h1>HMD SYSTEM</h1><h2>${title}</h2><p>${body}</p></body></html>`
  );
}
