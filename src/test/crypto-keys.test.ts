import { describe, expect, it } from "vitest";
import {
  base64ToBytes,
  bytesToBase64,
  decryptDigitalKey,
  encryptDigitalKey,
  hashDigitalKey,
} from "@/lib/crypto-keys";
import { inferProofMimeType, isSafeProofStoragePath } from "@/lib/proof-rules";

const SECRET = "test-encryption-secret-at-least-32-chars";

describe("Digital key encryption and storage safety", () => {
  it("encrypts and decrypts digital keys round-trip in iv.ct format", async () => {
    const plain = "KEYVAULT-XXXX-YYYY-ZZZZ";
    const encrypted = await encryptDigitalKey(plain, SECRET);
    const parts = encrypted.split(".");
    expect(parts).toHaveLength(2);
    expect(encrypted).not.toContain(plain);
    expect(await decryptDigitalKey(encrypted, SECRET)).toBe(plain);
  });

  it("rejects wrong secret, tampered ciphertext, and malformed payloads cleanly", async () => {
    const encrypted = await encryptDigitalKey("SECRET-KEY-1234", SECRET);
    await expect(decryptDigitalKey(encrypted, "wrong-secret-0000000000")).rejects.toThrow(
      /Unable to decrypt digital key/,
    );
    const [iv, ct] = encrypted.split(".");
    const tampered = `${iv}.A${ct!.slice(1)}`;
    await expect(decryptDigitalKey(tampered, SECRET)).rejects.toThrow(
      /Unable to decrypt digital key/,
    );
    await expect(decryptDigitalKey("not-a-valid-payload", SECRET)).rejects.toThrow(
      /Unable to decrypt digital key/,
    );
  });

  it("produces deterministic salted hashes matching production format", async () => {
    const h1 = await hashDigitalKey("KEY-1234", SECRET);
    const h2 = await hashDigitalKey("KEY-1234", SECRET);
    const h3 = await hashDigitalKey("KEY-5678", SECRET);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("handles large byte buffers in chunk-safe base64 conversion", () => {
    const raw = new Uint8Array(70_000);
    for (let i = 0; i < raw.length; i++) raw[i] = i & 0xff;
    const encoded = bytesToBase64(raw);
    const decoded = base64ToBytes(encoded);
    expect(decoded.length).toBe(raw.length);
    expect(decoded[12345]).toBe(raw[12345]);
  });

  it("confines payment proof storage paths and infers MIME types safely", () => {
    const valid = "11111111-1111-1111-1111-111111111111/22222222-2222-2222-2222-222222222222.png";
    expect(isSafeProofStoragePath(valid)).toBe(true);
    expect(inferProofMimeType(valid)).toBe("image/png");
    expect(isSafeProofStoragePath("../secret.png")).toBe(false);
    expect(isSafeProofStoragePath("/etc/passwd")).toBe(false);
    expect(isSafeProofStoragePath("user/../../file.jpg")).toBe(false);
    expect(isSafeProofStoragePath("user/file.svg")).toBe(false);
  });
});
