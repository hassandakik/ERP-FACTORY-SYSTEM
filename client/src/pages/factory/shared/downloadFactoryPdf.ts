import type { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { factorySetupText } from "@/i18n/catalog/factory-setup";

export async function downloadFactoryPdf(
  url: string,
  subject: string,
  toast: ReturnType<typeof useToast>["toast"]
): Promise<void> {
  if (!navigator.onLine) {
    toast({ title: factorySetupText("factory-setup.pdfNeedsAConnection"), variant: "destructive" });
    return;
  }
  try {
    await downloadFromUrl(url, {
      fileName: exportFileName(subject, "pdf"),
      headers: { Accept: "application/pdf" },
    });
  } catch (error) {
    toast({
      title: factorySetupText("factory-setup.exportFailed"),
      description: error instanceof Error ? error.message : factorySetupText("factory-setup.pleaseTryAgain"),
      variant: "destructive",
    });
  }
}
