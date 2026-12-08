import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertActiveUser, rateLimit, safeError } from "./security.server";
import { base64ToBytes, bytesToBase64 } from "./crypto-keys";
import {
  inferProofMimeType,
  isSafeProofStoragePath,
  PROOF_MAX_BYTES,
  validateProof,
} from "./proof-rules";

export const submitDepositProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        amount_paise: z.number().int().min(1000).max(10000000),
        reference: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9-]{6,64}$/, "Reference: 6–64 letters/numbers"),
        type: z.enum(["image/jpeg", "image/png", "image/webp"]),
        base64: z
          .string()
          .min(1)
          .max(Math.ceil(PROOF_MAX_BYTES / 3) * 4),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await rateLimit("deposit-proof", 5, 3600, context.userId);
    const db = await assertActiveUser(context.userId);
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(data.base64);
    } catch {
      throw new Error("Invalid screenshot.");
    }
    const extension = validateProof(bytes, data.type);
    const id = crypto.randomUUID();
    const path = `${context.userId}/${id}.${extension}`;
    const { error: uploadError } = await db.storage
      .from("payment-proofs")
      .upload(path, bytes, { contentType: data.type, upsert: false });
    if (uploadError) throw new Error("Screenshot upload failed. Please retry.");
    const { error } = await db.from("deposit_requests").insert({
      id,
      user_id: context.userId,
      amount_paise: data.amount_paise,
      reference: data.reference,
      proof_path: path,
    });
    if (error) {
      await db.storage.from("payment-proofs").remove([path]);
      safeError(error);
    }
    const { error: auditError } = await db.rpc("write_audit", {
      _actor: context.userId,
      _action: "deposit.requested",
      _type: "deposit",
      _id: id,
      _meta: { amount: data.amount_paise, proof: true },
    });
    if (auditError) console.error("Deposit activity log failed");
    return { ok: true };
  });

export const viewDepositProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ depositId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await rateLimit("proof-view", 60, 600, context.userId);
    const db = await assertActiveUser(context.userId);
    // Read authorization uses the existing owner/admin deposit policy before privileged storage access.
    const { data: deposit, error } = await context.supabase
      .from("deposit_requests")
      .select("proof_path")
      .eq("id", data.depositId)
      .maybeSingle();
    if (error || !isSafeProofStoragePath(deposit?.proof_path))
      throw new Error("Payment proof not found.");
    const { data: file, error: fileError } = await db.storage
      .from("payment-proofs")
      .download(deposit.proof_path);
    if (fileError || !file) throw new Error("Unable to open payment proof.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    return {
      base64: bytesToBase64(bytes),
      type: file.type || inferProofMimeType(deposit.proof_path),
    };
  });
