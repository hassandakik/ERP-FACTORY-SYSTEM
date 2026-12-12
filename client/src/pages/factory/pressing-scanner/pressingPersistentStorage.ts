/**
 * The pressing queue row is the only copy of a scan until it syncs, and
 * browsers may evict script-writable storage (iOS Safari after seven days
 * without use). Opening the scanner asks the browser to keep this origin's
 * storage persistent (audit S-15).
 */
export type PressingStoragePersistence = "persisted" | "not-persisted" | "unsupported";

type StorageManagerLike = Pick<StorageManager, "persist"> & Partial<Pick<StorageManager, "persisted">>;

function defaultStorageManager(): StorageManagerLike | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.storage;
}

export async function requestPersistentPressingStorage(
  storage: StorageManagerLike | undefined = defaultStorageManager()
): Promise<PressingStoragePersistence> {
  if (!storage || typeof storage.persist !== "function") return "unsupported";
  try {
    if (typeof storage.persisted === "function" && (await storage.persisted())) return "persisted";
    return (await storage.persist()) ? "persisted" : "not-persisted";
  } catch {
    return "not-persisted";
  }
}
