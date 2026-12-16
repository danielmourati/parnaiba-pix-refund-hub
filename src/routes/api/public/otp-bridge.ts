import { createFileRoute } from "@tanstack/react-router";
import {
  bridgeRequestSchema,
  isBridgeCallerAuthorized,
  isBridgeSecretConfigured,
} from "@/lib/refund/otp-bridge";
import { readServerEnv } from "@/lib/server-env";

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// Server-to-server only: the self-hosted copy has no service key, so it asks this deployment to
// validate the candidate and to create/check the code. Every call must carry OTP_BRIDGE_SECRET.
export const Route = createFileRoute("/api/public/otp-bridge")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = readServerEnv("OTP_BRIDGE_SECRET");
        if (!isBridgeSecretConfigured(secret)) return json({ error: "bridge_not_configured" }, 503);
        if (!(await isBridgeCallerAuthorized(request.headers.get("authorization"), secret))) {
          return json({ error: "unauthorized" }, 401);
        }

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return json({ error: "invalid_request" }, 400);
        }
        const parsed = bridgeRequestSchema.safeParse(payload);
        if (!parsed.success) return json({ error: "invalid_request" }, 400);

        const { refundOps, rollbackVerificationCode } =
          await import("@/lib/refund/refund-ops.server");
        const call = parsed.data;
        try {
          switch (call.operation) {
            case "searchCandidate":
              return json(await refundOps.searchCandidate(call.data), 200);
            case "requestCode":
              return json(
                call.deferWhatsApp
                  ? await refundOps.requestCode(call.data, { deferWhatsApp: true })
                  : await refundOps.requestCode(call.data),
                200,
              );
            case "verifyCode":
              return json(await refundOps.verifyCode(call.data), 200);
            case "submitPix":
              return json(
                call.deferWhatsApp
                  ? await refundOps.submitPix(call.data, { deferWhatsApp: true })
                  : await refundOps.submitPix(call.data),
                200,
              );
            case "rollbackCode":
              await rollbackVerificationCode(call.data.codeId);
              return json({ ok: true }, 200);
          }
        } catch (e) {
          console.error(`[otp-bridge] falha em ${call.operation}`, e);
          return json({ error: "operation_failed" }, 500);
        }
      },
    },
  },
});
