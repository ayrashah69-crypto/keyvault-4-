// Pure Web Crypto helpers for AES-256-GCM digital-key encryption and deterministic hashing.
// Preserves the existing `ivBase64.cipherBase64` and `SHA-256(secret:key)` storage format
// so all previously imported production digital keys remain readable.

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function base64ToBytes(encoded: string): Uint8Array {
  if (!encoded || typeof encoded !== "string") {
    throw new Error("Invalid base64 payload.");
  }
  try {
    const raw = atob(encoded);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = raw.charCodeAt(i);
    }
    return out;
  } catch {
    throw new Error("Invalid base64 payload.");
  }
}

async function importAesGcmKey(secret: string, usage: KeyUsage[]): Promise<CryptoKey> {
  if (!secret) {
    throw new Error("Key encryption secret is missing.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, usage);
}

export async function encryptDigitalKey(plain: string, secret: string): Promise<string> {
  if (!plain) throw new Error("Digital key value cannot be empty.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importAesGcmKey(secret, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plain),
  );
  return `${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptDigitalKey(encrypted: string, secret: string): Promise<string> {
  const parts = encrypted.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Unable to decrypt digital key.");
  }
  let iv: Uint8Array;
  let ct: Uint8Array;
  try {
    iv = base64ToBytes(parts[0]);
    ct = base64ToBytes(parts[1]);
  } catch {
    throw new Error("Unable to decrypt digital key.");
  }
  if (iv.length !== 12 || ct.length < 16) {
    throw new Error("Unable to decrypt digital key.");
  }
  try {
    const key = await importAesGcmKey(secret, ["decrypt"]);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as Uint8Array<ArrayBuffer> },
      key,
      ct as Uint8Array<ArrayBuffer>,
    );
    return new TextDecoder().decode(plaintext);
  } catch {
    throw new Error("Unable to decrypt digital key.");
  }
}

export async function hashDigitalKey(plain: string, secret: string): Promise<string> {
  if (!secret) throw new Error("Key encryption secret is missing.");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${secret}:${plain}`),
  );
  return bytesToBase64(new Uint8Array(digest));
}
