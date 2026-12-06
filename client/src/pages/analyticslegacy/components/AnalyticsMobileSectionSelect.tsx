import { Fragment } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import type { useAnalyticsLegacy } from "../useAnalyticsLegacy";

type AnalyticsState = ReturnType<typeof useAnalyticsLegacy>;

/** The phone section picker; the desktop page uses the left navigation instead. */
export function AnalyticsMobileSectionSelect({
  activeSection,
  setActiveSection,
  sidebarGroups,
}: Pick<AnalyticsState, "activeSection" | "setActiveSection" | "sidebarGroups">) {
  const { t } = useApplicationLanguage();
  return (
    <div className="md:hidden border-b bg-muted/30 py-2 shrink-0">
      <Select value={activeSection} onValueChange={setActiveSection}>
        <SelectTrigger
          className="w-full"
          data-testid="select-analytics-section"
          aria-label={t("analytics.sectionSelector")}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sidebarGroups.map((group) => (
            <Fragment key={group.label}>
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </div>
              {group.items.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))}
            </Fragment>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
