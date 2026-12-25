// Extracted from ./GITContainers.tsx: sends the server-generated container report to WhatsApp.
import { apiRequest } from "@/lib/queryClient";
import type { useGITContainersState } from "./useGITContainersState";
import { gitContainersText } from "@/i18n/catalog/git-containers";

export async function sendGitContainersToWhatsApp({
  setWaSending,
  toast,
}: {
  setWaSending: ReturnType<typeof useGITContainersState>["setWaSending"];
  toast: ReturnType<typeof useGITContainersState>["toast"];
}) {
  setWaSending(true);
  try {
    // Send no image payload — the server generates the PDF report itself,
    // avoiding the 2 MB Express JSON body limit that a base64 screenshot would exceed.
    await apiRequest("POST", "/api/git/send-containers-whatsapp", {});
    toast({
      title: gitContainersText("git-containers.sent"),
      description: gitContainersText("git-containers.containerReportSent"),
    });
  } catch (error: unknown) {
    toast({
      title: gitContainersText("git-containers.failedSend"),
      description: error instanceof Error ? error.message : gitContainersText("git-containers.unableSendContainer"),
      variant: "destructive",
    });
  } finally {
    setWaSending(false);
  }
}
