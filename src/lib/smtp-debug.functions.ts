import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ensureMaster } from "./authz.server";

export const getSmtpEnvStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Antes pública: expunha host/usuário SMTP e a presença da senha.
    await ensureMaster(context.supabase, context.userId);
    return {
      host: !!(process.env.SMTP_HOST || process.env.VITE_SMTP_HOST),
      port: !!(process.env.SMTP_PORT || process.env.VITE_SMTP_PORT),
      user: !!(process.env.SMTP_USER || process.env.VITE_SMTP_USER),
      pass: !!(process.env.SMTP_PASSWORD || process.env.VITE_SMTP_PASSWORD),
      from: !!(process.env.SMTP_FROM || process.env.VITE_SMTP_FROM),
      values: {
        host: process.env.SMTP_HOST || process.env.VITE_SMTP_HOST || "MISSING",
        port: process.env.SMTP_PORT || process.env.VITE_SMTP_PORT || "MISSING",
        user: process.env.SMTP_USER || process.env.VITE_SMTP_USER || "MISSING",
      }
    };
  });
