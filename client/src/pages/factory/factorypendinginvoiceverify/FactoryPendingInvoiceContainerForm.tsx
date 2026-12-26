// Extracted from ./FactoryPendingInvoiceVerifyCardSection.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Ship } from "lucide-react";
import { useFactoryPendingInvoiceVerifyState } from "./FactoryPendingInvoiceVerifyPageHeaderSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function FactoryPendingInvoiceContainerForm({
  assignContainerMutation,
  bookingInfo,
  canChange,
  containerNotes,
  containerNumber,
  destination,
  recordChanges,
  setBookingInfo,
  setContainerNotes,
  setContainerNumber,
  setDestination,
  setShippingCompany,
  shippingCompany,
}: Pick<
  ReturnType<typeof useFactoryPendingInvoiceVerifyState>,
  | "assignContainerMutation"
  | "bookingInfo"
  | "canChange"
  | "containerNotes"
  | "containerNumber"
  | "destination"
  | "recordChanges"
  | "setBookingInfo"
  | "setContainerNotes"
  | "setContainerNumber"
  | "setDestination"
  | "setShippingCompany"
  | "shippingCompany"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Card className="mb-6">
      <ContainerShippingCardHeader />
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium mb-1 block">{t("factory-sales.containerNumber")}</label>
            <Input
              value={containerNumber}
              onChange={(e) => setContainerNumber(e.target.value)}
              placeholder={t("factory-sales.eGMscu1234567")}
              data-testid="input-container-number"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">{t("factory-sales.shippingCompany")}</label>
            <Input
              value={shippingCompany}
              onChange={(e) => setShippingCompany(e.target.value)}
              placeholder={t("factory-sales.eGMscMaersk")}
              data-testid="input-shipping-company"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">{t("factory-sales.destination2")}</label>
            <Input
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder={t("factory-sales.eGRotterdamUk")}
              data-testid="input-destination"
            />
          </div>
        </div>
        <div>
          <label className="text-sm font-medium mb-1 block">{t("factory-sales.bookingInfo")}</label>
          <Input
            type="text"
            value={bookingInfo}
            onChange={(e) => setBookingInfo(e.target.value)}
            placeholder={t("factory-sales.quotationPriceOrBooking")}
            data-testid="input-booking-info"
          />
        </div>
        <div>
          <label className="text-sm font-medium mb-1 block">{t("factory-sales.containerNotes")}</label>
          <Textarea
            value={containerNotes}
            onChange={(e) => setContainerNotes(e.target.value)}
            placeholder={t("factory-sales.additionalNotes")}
            data-testid="input-container-notes"
          />
        </div>
        <Button
          variant="outline"
          onClick={() =>
            assignContainerMutation.mutate({
              containerNumber,
              shippingCompany,
              containerNotes,
              bookingInfo,
              destination,
            })
          }
          disabled={assignContainerMutation.isPending || !canChange}
          title={recordChanges.reason ?? undefined}
          data-testid="button-save-container"
        >
          <Ship className="me-2 h-4 w-4" />
          {t("factory-sales.saveContainerInfo")}
        </Button>
      </CardContent>
    </Card>
  );
}

function ContainerShippingCardHeader() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <CardHeader>
      <CardTitle className="text-lg flex items-center gap-2">
        <Ship className="h-5 w-5" />
        {t("factory-sales.containerShipping")}
      </CardTitle>
    </CardHeader>
  );
}
