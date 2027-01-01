/** The box around an account statement, in every company mode. */
export const STATEMENT_FRAME_CLASS = [
  "space-y-4 rounded-2xl border bg-card p-3 text-card-foreground lg:p-5",
  // Paper: no frame, black on white in either theme.
  "print:border-0 print:bg-white print:p-0 print:**:text-black!",
  "print:[&_:is(tr,th,[data-responsive-stat-card])]:bg-white!",
].join(" ");
