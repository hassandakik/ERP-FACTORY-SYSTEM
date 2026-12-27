import { Button } from "@/components/ui/button";
import type { SaveActionResult } from "@/hooks/use-save-action";
import { posCatalog } from "@/i18n/catalog/pos";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { MessageCircle } from "lucide-react";
import type { Voucher, VoucherWithItems } from "./posdaybook/types";

/** Sends the open sale's receipt to WhatsApp again. */
export function ResendWhatsappButton({
  voucherDetails,
  whatsappMutation,
}: {
  voucherDetails: VoucherWithItems | undefined;
  whatsappMutation: SaveActionResult<Voucher, Voucher>;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <Button
      variant="outline"
      disabled={!voucherDetails || whatsappMutation.isPending}
      onClick={() => voucherDetails && whatsappMutation.mutate(voucherDetails)}
    >
      <MessageCircle className="me-2 h-4 w-4" />
      {t("pos.pOSDaybookDialogSection.resendWhatsapp")}
    </Button>
  );
}
