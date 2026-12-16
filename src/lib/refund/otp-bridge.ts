import { z } from "zod";
import { PIX_KEY_TYPES } from "./validation";

/** Inputs of the candidate operations, shared by the server functions and the bridge endpoint. */
export const querySchema = z.string().trim().min(1).max(60);
export const editalSchema = z.string().trim().max(100).optional();
export const queryInput = z.object({ query: querySchema, edital: editalSchema });
export const verifyCodeInput = z.object({
  query: querySchema,
  edital: editalSchema,
  code: z.string().regex(/^\d{6}$/),
});
export const submitPixInput = z.object({
  query: querySchema,
  edital: editalSchema,
  token: z.string().regex(/^[0-9a-f]{64}$/),
  pixKeyType: z.enum(PIX_KEY_TYPES),
  pixKey: z.string().trim().min(1).max(100),
  declaracao: z.literal(true),
});

export const rollbackCodeInput = z.object({ codeId: z.string().uuid() });

export const bridgeRequestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("searchCandidate"), data: queryInput }),
  z.object({
    operation: z.literal("requestCode"),
    data: queryInput,
    deferWhatsApp: z.boolean().optional(),
  }),
  z.object({ operation: z.literal("verifyCode"), data: verifyCodeInput }),
  z.object({
    operation: z.literal("submitPix"),
    data: submitPixInput,
    deferWhatsApp: z.boolean().optional(),
  }),
  z.object({ operation: z.literal("rollbackCode"), data: rollbackCodeInput }),
]);
export type BridgeRequest = z.infer<typeof bridgeRequestSchema>;

/** A shorter shared secret is treated as not configured. */
export const OTP_BRIDGE_MIN_SECRET_LENGTH = 24;

/** Stable address of the bridge on the Lovable deployment; OTP_BRIDGE_URL overrides it. */
export const DEFAULT_OTP_BRIDGE_URL =
  "https://project--0f727d53-03fc-4f94-acff-d7761de8cb75.lovable.app/api/public/otp-bridge";

export function isBridgeSecretConfigured(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= OTP_BRIDGE_MIN_SECRET_LENGTH;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/** Checks `Authorization: Bearer <secret>` against the configured secret without leaking timing. */
export async function isBridgeCallerAuthorized(
  authorization: string | null,
  secret: string | undefined,
): Promise<boolean> {
  if (!isBridgeSecretConfigured(secret)) return false;
  const token = /^Bearer ([^\s,]+)$/.exec(authorization ?? "")?.[1];
  if (!token) return false;
  const [a, b] = await Promise.all([digest(token), digest(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
