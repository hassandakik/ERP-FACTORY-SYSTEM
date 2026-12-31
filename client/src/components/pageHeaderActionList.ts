import { Children, cloneElement, Fragment, isValidElement, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Action = ReturnType<typeof Children.toArray>[number];
type ActionProps = { children?: ReactNode; variant?: string; "data-phone-primary"?: boolean };

const propsOf = (action: Action): ActionProps => (isValidElement<ActionProps>(action) ? action.props : {});

const keyOf = (action: Action) => (isValidElement(action) ? action.key : null);

/** A fragment, or a `div` that only lays its buttons out: neither is an action itself. */
function isPlainWrapper(action: Action): boolean {
  if (!isValidElement(action)) return false;
  if (action.type === Fragment) return true;
  return (
    action.type === "div" && Object.keys(propsOf(action)).every((key) => key === "className" || key === "children")
  );
}

/** The single actions of a page header, whichever way the page groups them. */
export function headerActionList(children: ReactNode): Action[] {
  return Children.toArray(children).flatMap((action) =>
    isPlainWrapper(action)
      ? headerActionList(propsOf(action).children).map((inner, index) =>
          isValidElement(inner) ? cloneElement(inner, { key: `${String(keyOf(action))}/${inner.key ?? index}` }) : inner
        )
      : [action]
  );
}

const isStatus = (action: Action) => isValidElement(action) && action.type === Badge;
/** Read from the component's own mark: importing the period filter here would load it on every start. */
const isPeriod = (action: Action) =>
  isValidElement(action) && typeof action.type === "function" && "isPagePeriod" in action.type;
const isButton = (action: Action) => isValidElement(action) && action.type === Button;

/** The action a phone keeps in view: the marked one, else the filled button, else the page's period, else the last that does not delete. */
function mainAction(actions: Action[]): Action | undefined {
  return (
    actions.find((action) => propsOf(action)["data-phone-primary"]) ??
    actions.findLast((action) => isButton(action) && propsOf(action).variant === undefined) ??
    actions.find(isPeriod) ??
    actions.findLast((action) => propsOf(action).variant !== "destructive") ??
    actions.at(-1)
  );
}

export interface PhoneActionRun {
  hidden: boolean;
  actions: Action[];
}

/** Neighbouring actions grouped by whether a phone keeps them behind More; the order never changes. */
export function phoneActionRuns(actions: Action[], visibleLimit: number): PhoneActionRun[] {
  const real = actions.filter((action) => !isStatus(action));
  if (real.length <= visibleLimit) return [{ hidden: false, actions }];
  const main = mainAction(real);
  const runs: PhoneActionRun[] = [];
  for (const action of actions) {
    const hidden = action !== main && !isStatus(action);
    const run = runs.at(-1);
    if (run?.hidden === hidden) run.actions.push(action);
    else runs.push({ hidden, actions: [action] });
  }
  return runs;
}
