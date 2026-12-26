/** Text of the error help panel: the cause of each kind of error and the steps to fix it. */
import { defineModuleCatalog, type ModuleMessageKey } from "@/i18n/moduleCatalog";
import english from "./error-help.en.json";

export const errorHelpCatalog = defineModuleCatalog("error-help", english, {
  ar: () => import("./error-help.ar.json"),
  fr: () => import("./error-help.fr.json"),
});

export type ErrorHelpMessageKey = ModuleMessageKey<Extract<keyof typeof english, string>>;
