import type { ApplicationLanguage } from "@shared/applicationLanguageContract";

export type Phase7BackendMessagesEntry = Record<ApplicationLanguage, string> & {
  /** Identifiers and stored business values must not be translated as nested message fragments. */
  opaqueCaptures?: boolean;
};
