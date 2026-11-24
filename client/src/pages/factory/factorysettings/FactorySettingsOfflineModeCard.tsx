// Extracted from ./FactorySettingsView.tsx
import { OfflinePrepPanel } from "@/components/OfflinePrepPanel";
import { OfflineModePanel } from "@/components/OfflineModePanel";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WifiOff } from "lucide-react";

export function FactorySettingsOfflineModeCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WifiOff className="h-5 w-5 text-muted-foreground" />
          Offline Mode
        </CardTitle>
        <CardDescription>
          Prepare supported factory data for offline reads on this device. Only approved operations are available
          through a certified factory LAN server; returning to the cloud requires a supervised handover.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <OfflinePrepPanel />
        {OFFLINE_MODE_ENABLED && <OfflineModePanel />}
      </CardContent>
    </Card>
  );
}
