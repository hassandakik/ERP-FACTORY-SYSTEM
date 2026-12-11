import { useState } from "react";

/**
 * Lets a parent open a dialog that owns its own state. The parent bumps `openRequest`
 * (a counter); on the render that sees a new value the dialog opens and `opening` is
 * true, so the dialog can reset its own form in the same render (state adjusted during
 * render: React re-renders before painting, so no stale frame shows).
 */
export function useOpenOnRequest(openRequest: number) {
  const [seenRequest, setSeenRequest] = useState(openRequest);
  const [open, setOpen] = useState(false);
  const opening = openRequest !== seenRequest;
  if (opening) {
    setSeenRequest(openRequest);
    setOpen(true);
  }
  return { open: open || opening, setOpen, opening };
}
