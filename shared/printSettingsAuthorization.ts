/** Credential verification only; never grants a business-record or session override. */
export const PRINT_SETTINGS_AUTHORIZATION_PATH = "/api/factory/print-settings-authorize";

export function isPrintSettingsAuthorization(method: string, path: string): boolean {
  return method.toUpperCase() === "POST" && path === PRINT_SETTINGS_AUTHORIZATION_PATH;
}
