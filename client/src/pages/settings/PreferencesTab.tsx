import { Settings2 } from "lucide-react";
import { DateFormatSettingsCard } from "./DateFormatSettingsCard";
import { SectionHeading } from "@/components/ui/section-heading";

export function PreferencesTab() {
  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <SectionHeading>
          <Settings2 className="h-5 w-5" />
          Preferences
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">Customize your display and regional settings.</p>
      </div>
      <DateFormatSettingsCard />
    </div>
  );
}
