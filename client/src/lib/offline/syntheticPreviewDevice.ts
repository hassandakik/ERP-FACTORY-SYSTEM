import { browserDeviceKey, type BrowserActor } from "./browserOutboxHelpers";

type SealedDevicePassphrase = { version: 1; iv: string; body: string };

export function actorKey(actor: BrowserActor): string {
  return JSON.stringify([actor.companyId, actor.userId]);
}

function storageKey(actor: BrowserActor): string {
  return `erp:synthetic-preview-device-vault:${actorKey(actor)}`;
}

function bytes(value: string): Uint8Array<ArrayBuffer> {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

function encoded(value: ArrayBuffer | Uint8Array): string {
  const data = value instanceof Uint8Array ? value : new Uint8Array(value);
  let raw = "";
  for (const byte of data) raw += String.fromCharCode(byte);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function additionalData(actor: BrowserActor): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`synthetic-phone-preview-v1:${actorKey(actor)}`);
}

export async function syntheticPreviewDevicePassphrase(actor: BrowserActor): Promise<string | null> {
  const saved = localStorage.getItem(storageKey(actor));
  if (!saved) return null;
  try {
    const value = JSON.parse(saved) as SealedDevicePassphrase;
    if (value.version !== 1 || typeof value.iv !== "string" || typeof value.body !== "string") return null;
    const device = await browserDeviceKey(actor);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(value.iv), additionalData: additionalData(actor) },
      device.key,
      bytes(value.body)
    );
    const passphrase = new TextDecoder().decode(plain);
    return passphrase.length >= 32 ? passphrase : null;
  } catch {
    return null;
  }
}

export async function enrolledDevicePassphrase(actor: BrowserActor): Promise<string> {
  const current = await syntheticPreviewDevicePassphrase(actor);
  if (current) return current;
  const device = await browserDeviceKey(actor);
  const passphrase = encoded(crypto.getRandomValues(new Uint8Array(32)));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(actor) },
    device.key,
    new TextEncoder().encode(passphrase)
  );
  localStorage.setItem(storageKey(actor), JSON.stringify({ version: 1, iv: encoded(iv), body: encoded(body) }));
  return passphrase;
}
