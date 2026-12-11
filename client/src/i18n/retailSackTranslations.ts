import { installRetailSackTranslations } from "./retailFashionTranslations";
import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";
import { retailSackReportLabels } from "./retailSackReportLabels";
import { retailSackWorkflowLabels } from "./retailSackWorkflowLabels";
import { retailSackServerMessages } from "./retailSackServerMessages";
import { retailSackUiMessages } from "./retailSackUiMessages";

export const retailSackTranslations: readonly Phase3SharedUiEntry[] = [
  ...retailSackWorkflowLabels,
  ...retailSackReportLabels,
  ...retailSackUiMessages,
  ...retailSackServerMessages,
];

export function installSackCatalog() {
  installRetailSackTranslations(retailSackTranslations);
}
