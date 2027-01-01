import { useId, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneActions, type headerActionList } from "@/components/pageHeaderActionList";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { cn } from "@/lib/utils";

/** Phones show every action up to this count; above it, only the main action and a More toggle. */
const PHONE_VISIBLE_ACTION_LIMIT = 2;

/** Phones fill each wrapped row evenly; each action keeps its full label. */
export const PHONE_ACTION_ROW =
  "*:min-w-0 *:flex-auto sm:*:flex-none [&>button]:justify-center *:data-slot:justify-center";

/**
 * Page actions on phones: the main action and a "More" toggle share the first row, and the others
 * open below it on demand. The actions stay in the page (not a menu), so every dialog trigger and
 * dropdown keeps working. Each action always has its own wrapper, so one that appears once the
 * page has loaded never rebuilds the others under the user's finger; from `sm` up the wrappers
 * are `display: contents` and the header looks as before.
 */
export function PageHeaderActions({ actions }: { actions: ReturnType<typeof headerActionList> }) {
  const [expanded, setExpanded] = useState(false);
  const language = useApplicationLanguageCode();
  const extraId = useId();
  const items = phoneActions(actions, PHONE_VISIBLE_ACTION_LIMIT);
  const hiddenIds = items.flatMap((item, index) => (item.hidden ? [`${extraId}-${index}`] : []));
  return (
    <>
      {items.map((item, index) => (
        <ActionSlot key={item.key} id={`${extraId}-${index}`} hidden={item.hidden} expanded={expanded}>
          {item.action}
        </ActionSlot>
      ))}
      {hiddenIds.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="sm:hidden"
          aria-expanded={expanded}
          aria-controls={hiddenIds.join(" ")}
          onClick={() => setExpanded((open) => !open)}
          data-testid="button-page-header-more"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          {translateApplicationText("mobileNav.more", language)}
        </Button>
      )}
    </>
  );
}

interface ActionSlotProps {
  id: string;
  /** Whether a phone keeps this action behind More. */
  hidden: boolean;
  expanded: boolean;
  children: ReactNode;
}

function ActionSlot({ id, hidden, expanded, children }: ActionSlotProps) {
  const folded = expanded ? "order-last grid w-full basis-full grid-cols-1 sm:contents" : "hidden sm:contents";
  return (
    <div
      id={id}
      className={cn(PHONE_ACTION_ROW, hidden ? folded : "contents")}
      data-testid={hidden ? "page-header-more-actions" : undefined}
    >
      {children}
    </div>
  );
}
