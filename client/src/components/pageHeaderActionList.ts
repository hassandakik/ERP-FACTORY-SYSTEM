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

export interface PhoneAction {
  /** Whether a phone keeps this action behind More. */
  hidden: boolean;
  action: Action;
  /** Follows the action, not its place among the visible ones, so a new neighbour never remounts it. */
  key: string;
}

/** Marks what a phone keeps behind More; the order never changes. */
export function phoneActions(actions: Action[], visibleLimit: number): PhoneAction[] {
  const real = actions.filter((action) => !isStatus(action));
  const main = real.length > visibleLimit ? mainAction(real) : undefined;
  return actions.map((action, index) => ({
    hidden: main !== undefined && action !== main && !isStatus(action),
    action,
    key: keyOf(action) ?? `text-${index}`,
  }));
}
