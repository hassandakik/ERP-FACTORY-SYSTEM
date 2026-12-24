// Extracted from ./LabelBannersSettings.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ImageIcon } from "lucide-react";

export function LabelBannersSettingsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ImageIcon className="h-4 w-4 text-muted-foreground" />
          How this works
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground space-y-2">
        <p>
          Each color slot maps to a design option that can be assigned to a bale product. The new label uses the slot color and uploaded artwork in its left panel; the paper and sticker formats share the same artwork.
        </p>
        <p>
          Built-in colors (purple, green, gold, white, red) cannot be deleted, but you can upload a custom banner for
          any of them. Only uploaded images are used. Empty slots have no banner artwork. Custom colors you add here
          appear in the design picker on all product forms.
        </p>
        <p>
          For the new side panel, use portrait or square logo artwork with the brand name in the image. Preview the label before changing the color or logo. Existing artwork remains usable; images are contained without cropping.
        </p>
      </CardContent>
    </Card>
  );
}
