import { describe, expect, it } from "vitest";
import { PROOF_MAX_BYTES, validateProof } from "../lib/proof-rules";
describe("Private payment screenshot validation", () => {
  it("accepts matching JPEG, PNG and WebP signatures", () => {
    expect(validateProof(new Uint8Array([255,216,255,0]), "image/jpeg")).toBe("jpg");
    expect(validateProof(new Uint8Array([137,80,78,71,13,10,26,10]), "image/png")).toBe("png");
    expect(validateProof(new TextEncoder().encode("RIFF0000WEBP"), "image/webp")).toBe("webp");
  });
  it("rejects mislabeled files and SVG/HTML", () => {
    expect(() => validateProof(new TextEncoder().encode("<svg onload='alert(1)'>"), "image/png")).toThrow();
    expect(() => validateProof(new Uint8Array([255,216,255]), "image/png")).toThrow();
  });
  it("enforces a 5 MB maximum and rejects empty files", () => {
    expect(PROOF_MAX_BYTES).toBe(5242880);
    expect(() => validateProof(new Uint8Array(5242881), "image/png")).toThrow();
    expect(() => validateProof(new Uint8Array(), "image/jpeg")).toThrow();
  });
});