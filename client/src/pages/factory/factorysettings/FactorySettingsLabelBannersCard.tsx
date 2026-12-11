// Extracted from ./FactorySettingsView.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Images } from "lucide-react";
import type { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";

export function FactorySettingsLabelBannersCard({
  navigate,
}: {
  navigate: ReturnType<typeof useFactorySettingsViewBindings>["navigate"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Images className="h-5 w-5 text-muted-foreground" />
          Label Banner Images
        </CardTitle>
        <CardDescription>
          Replace the colored HMD header banners printed on A4 bale labels. Upload your own image for each of the 5
          design colors (purple, green, gold, white, red).
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <Button
          variant="outline"
          onClick={() => navigate("/factory/label-banners")}
          data-testid="button-open-label-banners"
        >
          <Images className="h-4 w-4 me-2" />
          Manage Label Banners
          <ArrowRight className="h-4 w-4 ms-2 rtl:-scale-x-100" />
        </Button>
      </CardContent>
    </Card>
  );
}
