/** Workstation-only QZ signing. The PKCS#8 key is imported non-extractable
 * into Web Crypto and stored in IndexedDB, never uploaded or kept in localStorage.
 * Use a dedicated trusted QZ certificate/key pair provisioned by the administrator. */
export type QzWorkstationCredential = { id: string; certificate: string; key: CryptoKey };
const DB_NAME = "factory-qz-workstation";
const STORE = "credential";

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function readQzCredential(): Promise<QzWorkstationCredential | null> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get("local");
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

async function writeCredential(value: QzWorkstationCredential | null): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      if (value) store.put(value, "local");
      else store.delete("local");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Could not save printer credential."));
    });
  } finally { db.close(); }
}

export async function importQzCredential(certificate: File, privateKey: File): Promise<void> {
  if (!window.isSecureContext || !crypto.subtle) throw new Error("Printer signing requires HTTPS.");
  if (certificate.size > 100_000 || privateKey.size > 100_000) throw new Error("Invalid certificate or private key file.");
  const cert = (await certificate.text()).trim();
  if (!cert.includes("-----BEGIN CERTIFICATE-----") || !cert.includes("-----END CERTIFICATE-----")) {
    throw new Error("Select the trusted QZ digital-certificate.txt file.");
  }
  const pem = (await privateKey.text()).trim();
  if (!pem.startsWith("-----BEGIN PRIVATE KEY-----") || !pem.endsWith("-----END PRIVATE KEY-----")) {
    throw new Error("Select an unencrypted PKCS#8 private-key.pem file dedicated to this workstation.");
  }
  const encoded = pem.replace("-----BEGIN PRIVATE KEY-----", "").replace("-----END PRIVATE KEY-----", "").replace(/\s/g, "");
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  try {
    const key = await crypto.subtle.importKey("pkcs8", bytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-512" }, false, ["sign"]);
    if ((key.algorithm as RsaHashedKeyAlgorithm).modulusLength < 2048) throw new Error("Use an RSA key of at least 2048 bits.");
    await writeCredential({ id: crypto.randomUUID(), certificate: cert, key });
  } finally { bytes.fill(0); }
}

export function clearQzCredential(): Promise<void> { return writeCredential(null); }

export async function signQzMessage(credential: QzWorkstationCredential, message: string): Promise<string> {
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", credential.key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}
