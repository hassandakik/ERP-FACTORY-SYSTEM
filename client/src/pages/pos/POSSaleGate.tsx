// What the POS shows before a sale can be rung up: the cashier's shops loading,
// inventory that failed to load, a cashier with no shop, or an admin choosing one.
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { MapPin } from "lucide-react";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { avatarColor } from "@/lib/avatars";
import { ErrorState } from "@/components/ui/page-state";
import type { AuthMe } from "@shared/apiTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import type { PosLocationChoice } from "./sale/posSaleContracts";

export interface POSSaleGateProps {
  posUser?: AuthMe | null;
  editVoucherId?: string;
  location: PosLocationChoice;
  locationsLoading: boolean;
  inventoryError: unknown;
  onRetryInventory: () => void;
  children: ReactNode;
}

export function POSSaleGate({
  posUser,
  editVoucherId,
  location,
  locationsLoading,
  inventoryError,
  onRetryInventory,
  children,
}: POSSaleGateProps) {
  const { t } = useModuleTranslation(posCatalog);
  if (posUser && locationsLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 gap-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        <p className="text-muted-foreground text-sm">{t("pos.pOS.loadingLocation")}</p>
      </div>
    );
  }

  if (inventoryError) {
    return (
      <div className="p-4 md:p-6">
        <ErrorState
          title={t("pos.pOS.inventoryUnavailable")}
          description={t("pos.pOS.posInventoryCouldNotBeLoaded")}
          actionLabel={t("pos.retryInventory")}
          onAction={onRetryInventory}
        />
      </div>
    );
  }

  // Always bind a concrete array before rendering the POS location picker.
  // This also covers initial query hydration for cashier sessions.
  if (posUser && !locationsLoading && (location.assigned ?? []).length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 gap-2">
        <p className="font-semibold">{t("pos.pOS.noLocationAssigned")}</p>
        <p className="text-muted-foreground text-sm">{t("pos.pOS.contactYourAdministratorToBeAssigned")}</p>
      </div>
    );
  }

  if (!location.active && !posUser && !editVoucherId) {
    return <PosLocationChooser location={location} />;
  }

  return <>{children}</>;
}

/** The places an administrator can sell from. */
function PosLocationChooser({ location }: Pick<POSSaleGateProps, "location">) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-8">
      <QuietPageHeader
        title={t("pos.pOS.pointOfSale")}
        subtitle={t("pos.chooseTheLocationTo")}
        showBackButton={false}
      />
      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
        {location.all.map((loc) => (
          <Card
            key={loc.id}
            role="button"
            tabIndex={0}
            className="flex cursor-pointer items-center gap-3 rounded-2xl p-5 hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
            onClick={() => location.selectForAdmin(loc)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                location.selectForAdmin(loc);
              }
            }}
            data-testid={`card-pos-location-${loc.id}`}
          >
            <span className={`grid size-10 shrink-0 place-items-center rounded-lg border ${avatarColor(loc.name)}`}>
              <MapPin className="size-5" aria-hidden="true" />
            </span>
            <h3 className="text-base font-semibold">{loc.name}</h3>
          </Card>
        ))}
      </div>
    </div>
  );
}
