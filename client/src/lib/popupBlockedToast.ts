import { panelsText } from "@/i18n/catalog/panels";
/** The toast every print or preview shows when the browser blocks its new window. */
export const POPUP_BLOCKED_TOAST = {
  get title() {
    return panelsText("panels.popUpBlocked");
  },
  get description() {
    return panelsText("panels.allowPopUpsFor");
  },
  variant: "destructive",
} as const;
