import { useId, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phoneActionRuns, type headerActionList } from "@/components/pageHeaderActionList";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { cn } from "@/lib/utils";

/** Phones show every action up to this count; above it, only the main action and a More toggle. */
const PHONE_VISIBLE_ACTION_LIMIT = 2;

/**
 * Page actions on phones: the main action and a "More" toggle share the first row, and the others
 * open below it on demand. The actions stay in the page (not a menu), so every dialog trigger and
 * dropdown keeps working; from `sm` up the wrappers are `display: contents` and the header looks
 * as before.
 */
export function PageHeaderActions({ actions }: { actions: ReturnType<typeof headerActionList> }) {
  const [expanded, setExpanded] = useState(false);
  const language = useApplicationLanguageCode();
  const extraId = useId();
  const runs = phoneActionRuns(actions, PHONE_VISIBLE_ACTION_LIMIT);
  if (runs.every((run) => !run.hidden)) return <>{actions}</>;
  const idOf = (index: number) => `${extraId}-${index}`;
  return (
    <>
      {runs.map((run, index) => (
        <ActionRun key={idOf(index)} id={idOf(index)} hidden={run.hidden} expanded={expanded}>
          {run.actions}
        </ActionRun>
      ))}
      <Button
        type="button"
        variant="outline"
        className="sm:hidden"
        aria-expanded={expanded}
        aria-controls={runs.flatMap((run, index) => (run.hidden ? [idOf(index)] : [])).join(" ")}
        onClick={() => setExpanded((open) => !open)}
        data-testid="button-page-header-more"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        {translateApplicationText("mobileNav.more", language)}
      </Button>
    </>
  );
}

interface ActionRunProps {
  id: string;
  /** Whether a phone keeps these actions behind More. */
  hidden: boolean;
  expanded: boolean;
  children: ReactNode;
}

function ActionRun({ id, hidden, expanded, children }: ActionRunProps) {
  if (!hidden) return <>{children}</>;
  return (
    <div
      id={id}
      className={cn(
        "sm:contents",
        expanded ? "order-last grid w-full basis-full grid-cols-1 gap-2 *:min-w-0" : "hidden"
      )}
      data-testid="page-header-more-actions"
    >
      {children}
    </div>
  );
}
