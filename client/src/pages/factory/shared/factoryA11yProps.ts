/**
 * An accessible name together with the control's test id, spread as one prop
 * so adding the name does not lengthen the component that renders it.
 */
export const labelled = (label: string, testId: string) => ({ "aria-label": label, "data-testid": testId });
