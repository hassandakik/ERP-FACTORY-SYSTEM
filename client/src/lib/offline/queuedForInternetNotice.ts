/**
 * On a PC's offline copy some actions only the cloud can do (a WhatsApp
 * message, for example). The local server keeps them and answers with
 * `X-Offline-Queued`; this tells the person it goes out later, after the
 * screen's own message, which was written for a cloud that did it at once.
 */
import { toast } from "@/hooks/use-toast";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { formatServerMessage } from "@shared/i18n/serverMessages";

const AFTER_THE_SCREENS_OWN_MS = 1_200;

export function noticeQueuedForInternet(response: Response): void {
  if (response.headers?.get("X-Offline-Queued") !== "1") return;
  setTimeout(() => {
    toast({ title: formatServerMessage("OFFLINE_PC_LOCAL_QUEUED", getInterfaceLanguage()) });
  }, AFTER_THE_SCREENS_OWN_MS);
}
