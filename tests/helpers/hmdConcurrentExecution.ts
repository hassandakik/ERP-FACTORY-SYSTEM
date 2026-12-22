import type { SecurityStore, SecurityTransaction } from "hmd-system-connector/security";

// Force two real transactions past the same absent receipt before either can
// consume the approval. A later request would correctly return a replay.
export function withConcurrentExecution<C>(store: SecurityStore<C>) {
  let afterLookup: ((context: C, key: string, missing: boolean) => Promise<void>) | undefined;

  function transaction<T>(work: (tx: SecurityTransaction<C>) => Promise<T>): Promise<T> {
    const wait = afterLookup;
    if (!wait) return store.transaction(work);
    return store.transaction((tx) =>
      work({
        ...tx,
        async get(namespace, key) {
          const value = await tx.get(namespace, key);
          if (namespace === "idempotency") await wait(tx.context, key, value === null);
          return value;
        },
      })
    );
  }

  async function race<T>(execute: () => Promise<T>) {
    const reads: { context: C; key: string; missing: boolean }[] = [];
    const { promise: ready, resolve: release } = Promise.withResolvers<void>();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      release();
    }, 5000);
    afterLookup = async (context, key, missing) => {
      reads.push({ context, key, missing });
      if (reads.length === 2) release();
      await ready;
    };
    try {
      const results = await Promise.allSettled([execute(), execute()]);
      if (
        timedOut ||
        reads.length !== 2 ||
        reads[0].context === reads[1].context ||
        reads[0].key !== reads[1].key ||
        !reads.every((read) => read.missing)
      ) {
        throw new Error("Expected two simultaneous transactions with the same uncommitted receipt");
      }
      return results;
    } finally {
      clearTimeout(timer);
      afterLookup = undefined;
    }
  }
  return { transaction, race };
}
