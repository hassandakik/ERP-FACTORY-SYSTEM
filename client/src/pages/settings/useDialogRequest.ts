import { useCallback, useState } from "react";

/** A request for a dialog to open with a payload; `seq` makes repeated identical requests distinct. */
export type DialogRequest<T> = T & { seq: number };

/** Parent side: hold the latest request and send new ones. */
export function useDialogRequester<T extends object>() {
  const [request, setRequest] = useState<DialogRequest<T> | null>(null);
  const send = useCallback(
    (payload: T) => setRequest((previous) => ({ ...payload, seq: (previous?.seq ?? 0) + 1 })),
    []
  );
  return [request, send] as const;
}

/**
 * Dialog side: returns the request on the render it arrives (else null), so the dialog can
 * load the payload into its own state during that render (no stale frame, no effect).
 */
export function useArrivingDialogRequest<T>(request: DialogRequest<T> | null): DialogRequest<T> | null {
  const [seenSeq, setSeenSeq] = useState(request?.seq ?? 0);
  const arrived = request && request.seq !== seenSeq ? request : null;
  if (arrived) setSeenSeq(arrived.seq);
  return arrived;
}
