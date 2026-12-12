import type { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";

export async function downloadFactoryPdf(
  url: string,
  subject: string,
  toast: ReturnType<typeof useToast>["toast"]
): Promise<void> {
  if (!navigator.onLine) {
    toast({ title: "PDF needs a connection", variant: "destructive" });
    return;
  }
  try {
    await downloadFromUrl(url, {
      fileName: exportFileName(subject, "pdf"),
      headers: { Accept: "application/pdf" },
    });
  } catch (error) {
    toast({
      title: "Export failed",
      description: error instanceof Error ? error.message : "Please try again.",
      variant: "destructive",
    });
  }
}
