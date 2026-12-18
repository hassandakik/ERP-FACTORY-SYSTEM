import { defineModuleCatalog } from "@/i18n/moduleCatalog";
import english from "./stock-directory.en.json";

export const stockDirectoryCatalog = defineModuleCatalog("stock-directory", english, {
  ar: () => import("./stock-directory.ar.json"),
  fr: () => import("./stock-directory.fr.json"),
});
