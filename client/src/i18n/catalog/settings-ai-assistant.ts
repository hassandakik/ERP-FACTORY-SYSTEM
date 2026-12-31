/** Interface text of Settings, AI assistant. */
import { defineModuleCatalog } from "@/i18n/moduleCatalog";
import english from "./settings-ai-assistant.en.json";

export const settingsAiAssistantCatalog = defineModuleCatalog("settings-ai-assistant", english, {
  ar: () => import("./settings-ai-assistant.ar.json"),
  fr: () => import("./settings-ai-assistant.fr.json"),
});
