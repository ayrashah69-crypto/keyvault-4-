export const PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const PROOF_PATH_RE = /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/i;

export function validateProof(bytes: Uint8Array, type: string) {
  if (!bytes.length || bytes.length > PROOF_MAX_BYTES)
    throw new Error("Screenshot must be between 1 byte and 5 MB.");
  const png =
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71 &&
    bytes[4] === 13 &&
    bytes[5] === 10 &&
    bytes[6] === 26 &&
    bytes[7] === 10;
  const jpg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const webp =
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!(
    (type === "image/png" && png) ||
    (type === "image/jpeg" && jpg) ||
    (type === "image/webp" && webp)
  )) {
    throw new Error("Upload a genuine JPG, PNG or WebP screenshot.");
  }
  return type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
}

export function isSafeProofStoragePath(path: string | null | undefined): path is string {
  if (!path || typeof path !== "string") return false;
  if (path.includes("..") || path.includes("\\") || path.startsWith("/")) return false;
  return PROOF_PATH_RE.test(path);
}

export function inferProofMimeType(path: string): "image/jpeg" | "image/png" | "image/webp" {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}
