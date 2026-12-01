import { useToast } from "@/hooks/use-toast";
import { openPosReceiptPdf } from "./openPosReceiptPdf";

/** Opens the server-rendered receipt PDF, and says so when the browser blocked the pop-up. */
export function usePrintPosReceipt(): (voucherId: number) => void {
  const { toast } = useToast();
  return (voucherId) => {
    if (openPosReceiptPdf(voucherId)) return;
    toast({ title: "Pop-up blocked", description: "Allow pop-ups to open the receipt PDF.", variant: "destructive" });
  };
}
