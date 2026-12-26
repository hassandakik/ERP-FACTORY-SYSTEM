import { useId, useState, type Children } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { cn } from "@/lib/utils";

/** Phones show every action up to this count; above it, only the primary action and a More toggle. */
const PHONE_VISIBLE_ACTION_LIMIT = 3;

/**
 * Long action lists on phones. Pages put the primary action last, so a phone keeps that one and
 * a "More" toggle on the first row and shows the others below it on demand. The actions stay in
 * the page (not a menu), so every dialog trigger and dropdown keeps working; from `sm` up the
 * wrapper is `display: contents` and the header looks as before.
 */
export function PageHeaderActions({ actions }: { actions: ReturnType<typeof Children.toArray> }) {
  const [expanded, setExpanded] = useState(false);
  const language = useApplicationLanguageCode();
  const extraId = useId();
  if (actions.length <= PHONE_VISIBLE_ACTION_LIMIT) return <>{actions}</>;
  const primary = actions[actions.length - 1];
  return (
    <>
      <div
        id={extraId}
        className={cn(
          "sm:contents",
          expanded ? "order-last grid w-full basis-full grid-cols-1 gap-2 *:min-w-0" : "hidden"
        )}
        data-testid="page-header-more-actions"
      >
        {actions.slice(0, -1)}
      </div>
      {primary}
      <Button
        type="button"
        variant="outline"
        className="sm:hidden"
        aria-expanded={expanded}
        aria-controls={extraId}
        onClick={() => setExpanded((open) => !open)}
        data-testid="button-page-header-more"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        {translateApplicationText("mobileNav.more", language)}
      </Button>
    </>
  );
}
