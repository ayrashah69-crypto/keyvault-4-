import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { contactSchema } from "./contact-rules";
import { admin, rateLimit, safeError, verifyCaptcha } from "./security.server";

export const submitContactFn = createServerFn({ method: "POST" })
  .inputValidator((d) => contactSchema.extend({ captcha: z.string().optional() }).parse(d))
  .handler(async ({ data }) => {
    await rateLimit("contact", 5, 3600);
    await verifyCaptcha(data.captcha);
    const db = await admin();
    const { error } = await db.rpc("write_audit", {
      _actor: null,
      _action: "contact.submitted",
      _type: "contact",
      _id: data.email,
      _meta: {
        name: data.name,
        email: data.email,
        message: data.message,
      },
    });
    if (error) safeError(error);
    return { ok: true };
  });
