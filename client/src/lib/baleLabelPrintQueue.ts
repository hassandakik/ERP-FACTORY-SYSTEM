type Entry<T> = {
  prepare: () => Promise<T>;
  finish: (prepared: PromiseSettledResult<T>) => Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

/** Workstation-local bounded FIFO. At most one batch is being prepared (or
 * held ready) ahead of one batch being submitted. Preparing the next PDFs
 * while QZ acknowledges the current pair hides rendering latency without
 * changing printer order, signing, label content or failure semantics. */
export function createOrderedLabelPrintQueue<T>() {
  const waiting: Entry<T>[] = [];
  let preparing = false;
  let submitting = false;
  let ready: { entry: Entry<T>; result: PromiseSettledResult<T> } | undefined;

  function pump(): void {
    if (!submitting && ready) {
      const { entry, result } = ready;
      ready = undefined;
      submitting = true;
      // Invoke finish before starting the next preparation, so the first
      // batch enters the signed QZ session before the next validation.
      void Promise.resolve()
        .then(() => entry.finish(result))
        .then(entry.resolve, entry.reject)
        .finally(() => {
          submitting = false;
          pump();
        });
    }
    if (!preparing && !ready && waiting.length) {
      const entry = waiting.shift();
      if (!entry) return;
      preparing = true;
      void Promise.resolve()
        .then(entry.prepare)
        .then(
          (value) => {
            ready = { entry, result: { status: "fulfilled", value } };
          },
          (reason) => {
            ready = { entry, result: { status: "rejected", reason } };
          }
        )
        .then(() => {
          preparing = false;
          pump();
        });
    }
  }

  function enqueue(prepare: Entry<T>["prepare"], finish: Entry<T>["finish"]): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      waiting.push({ prepare, finish, resolve, reject });
      pump();
    });
  }
  return { enqueue };
}
