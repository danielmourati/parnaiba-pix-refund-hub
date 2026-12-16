import { z } from "zod";
import {
  findCandidate,
  findRequest,
  generateCode,
  generateToken,
  hashCode,
  sha256Hex,
  supabaseAdmin,
} from "./refund.server";
import { listRuntimeEnvKeys, readServerEnv, readServerEnvMap } from "@/lib/server-env";
import { sendRefundMessage } from "./refund-message.server";
import {
  DEFAULT_OTP_BRIDGE_URL,
  OTP_BRIDGE_MIN_SECRET_LENGTH,
  isBridgeSecretConfigured,
  type queryInput,
  type submitPixInput,
  type verifyCodeInput,
} from "./otp-bridge";
import {
  CODE_TTL_MINUTES,
  MAX_CODE_ATTEMPTS,
  RESEND_COOLDOWN_SECONDS,
  SESSION_TTL_MINUTES,
  checkCodeUsable,
  formatCelular,
  maskCelular,
  maskName,
  maskPixKey,
  validatePixKey,
  type PixKeyType,
} from "./validation";

export type RefundStatus = "sem_pedido" | "solicitado" | "pago";

type QueryData = z.infer<typeof queryInput>;

async function searchCandidate(data: QueryData) {
  const candidate = await findCandidate(data.query);
  if (!candidate) return { found: false as const };
  const request = await findRequest(candidate.id);
  const status: RefundStatus = !request
    ? "sem_pedido"
    : request.status === "pago"
      ? "pago"
      : "solicitado";
  return {
    found: true as const,
    nome: maskName(candidate.nome),
    celular: maskCelular(candidate.celular),
    valorCentavos: candidate.valor_centavos,
    status,
    protocolo: request?.protocolo ?? null,
    paidAt: request?.paid_at ?? null,
  };
}

async function requestCode(data: QueryData) {
  const candidate = await findCandidate(data.query);
  if (!candidate) return { ok: false as const, reason: "not_found" as const };
  const request = await findRequest(candidate.id);
  if (request?.status === "pago") return { ok: false as const, reason: "already_paid" as const };
  if (!candidate.celular) return { ok: false as const, reason: "no_phone" as const };

  const { data: last } = await supabaseAdmin
    .from("verification_codes")
    .select("created_at")
    .eq("candidate_id", candidate.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last) {
    const elapsed = (Date.now() - new Date(last.created_at).getTime()) / 1000;
    if (elapsed < RESEND_COOLDOWN_SECONDS) {
      return {
        ok: false as const,
        reason: "cooldown" as const,
        retryInSeconds: Math.ceil(RESEND_COOLDOWN_SECONDS - elapsed),
      };
    }
  }

  const code = generateCode();
  const { data: row, error } = await supabaseAdmin
    .from("verification_codes")
    .insert({
      candidate_id: candidate.id,
      code_hash: await hashCode(candidate.id, code),
      expires_at: new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (error || !row) throw new Error("Falha ao gerar o código");

  const sent = await sendRefundMessage({
    kind: "codigo",
    to: candidate.celular,
    nome: candidate.nome,
    code,
    valorCentavos: candidate.valor_centavos,
  });
  if (!sent.sent) {
    await supabaseAdmin.from("verification_codes").delete().eq("id", row.id);
    return { ok: false as const, reason: "whatsapp_unavailable" as const };
  }
  return {
    ok: true as const,
    celular: maskCelular(candidate.celular),
    validMinutes: CODE_TTL_MINUTES,
  };
}

async function verifyCode(data: z.infer<typeof verifyCodeInput>) {
  const candidate = await findCandidate(data.query);
  if (!candidate) return { ok: false as const, reason: "invalid" as const, remaining: 0 };

  const { data: row } = await supabaseAdmin
    .from("verification_codes")
    .select("id, code_hash, expires_at, attempts, used_at")
    .eq("candidate_id", candidate.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return { ok: false as const, reason: "expired" as const, remaining: 0 };

  const usable = checkCodeUsable({
    expiresAt: row.expires_at,
    attempts: row.attempts,
    usedAt: row.used_at,
  });
  if (usable !== "ok") {
    return {
      ok: false as const,
      reason:
        usable === "too_many_attempts" ? ("too_many_attempts" as const) : ("expired" as const),
      remaining: 0,
    };
  }

  if ((await hashCode(candidate.id, data.code)) !== row.code_hash) {
    const attempts = row.attempts + 1;
    await supabaseAdmin.from("verification_codes").update({ attempts }).eq("id", row.id);
    const remaining = Math.max(0, MAX_CODE_ATTEMPTS - attempts);
    return {
      ok: false as const,
      reason: remaining === 0 ? ("too_many_attempts" as const) : ("invalid" as const),
      remaining,
    };
  }

  const token = generateToken();
  const { error } = await supabaseAdmin
    .from("verification_codes")
    .update({
      used_at: new Date().toISOString(),
      session_token_hash: await sha256Hex(token),
      session_expires_at: new Date(Date.now() + SESSION_TTL_MINUTES * 60_000).toISOString(),
    })
    .eq("id", row.id);
  if (error) throw new Error("Falha ao validar o código");

  const request = await findRequest(candidate.id);
  return {
    ok: true as const,
    token,
    candidate: {
      nome: candidate.nome,
      cpf: candidate.cpf,
      matricula: candidate.matricula,
      celular: candidate.celular ? formatCelular(candidate.celular) : "",
      cargo: candidate.cargo,
      valorCentavos: candidate.valor_centavos,
    },
    request: request
      ? {
          protocolo: request.protocolo,
          status: request.status,
          pixKeyType: request.pix_key_type as PixKeyType,
          pixKey: request.pix_key,
        }
      : null,
  };
}

async function submitPix(data: z.infer<typeof submitPixInput>) {
  const candidate = await findCandidate(data.query);
  if (!candidate) return { ok: false as const, error: "Inscrição não encontrada." };

  const { data: session } = await supabaseAdmin
    .from("verification_codes")
    .select("id, session_expires_at")
    .eq("candidate_id", candidate.id)
    .eq("session_token_hash", await sha256Hex(data.token))
    .maybeSingle();
  if (
    !session?.session_expires_at ||
    new Date(session.session_expires_at).getTime() <= Date.now()
  ) {
    return {
      ok: false as const,
      error: "Sua verificação expirou. Peça um novo código.",
      expired: true,
    };
  }

  const pix = validatePixKey(data.pixKeyType, data.pixKey, candidate.cpf);
  if (!pix.ok) return { ok: false as const, error: pix.error };

  const existing = await findRequest(candidate.id);
  if (existing?.status === "pago") {
    return { ok: false as const, error: "Este reembolso já foi pago e não pode ser alterado." };
  }

  let protocolo: string;
  if (existing) {
    const { error } = await supabaseAdmin
      .from("refund_requests")
      .update({
        pix_key_type: data.pixKeyType,
        pix_key: pix.key,
        declarou_titularidade: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .eq("status", "solicitado");
    if (error) throw new Error("Falha ao gravar o pedido");
    protocolo = existing.protocolo;
  } else {
    const { data: created, error } = await supabaseAdmin
      .from("refund_requests")
      .insert({
        candidate_id: candidate.id,
        pix_key_type: data.pixKeyType,
        pix_key: pix.key,
        declarou_titularidade: true,
      })
      .select("id, protocolo")
      .single();
    if (error || !created) throw new Error("Falha ao gravar o pedido");
    protocolo = created.protocolo;
  }

  await supabaseAdmin
    .from("verification_codes")
    .update({ session_expires_at: new Date().toISOString() })
    .eq("id", session.id);

  try {
    await sendRefundMessage({
      kind: "pedido",
      to: candidate.celular,
      nome: candidate.nome,
      protocolo,
      pixMasked: maskPixKey(pix.key),
      valorCentavos: candidate.valor_centavos,
    });
  } catch (e) {
    console.error("[refund] falha ao enviar mensagem de pedido recebido", e);
  }

  return {
    ok: true as const,
    protocolo,
    valorCentavos: candidate.valor_centavos,
    pixMasked: maskPixKey(pix.key),
  };
}

/** The candidate operations, run against the database with the service client. */
export const refundOps = { searchCandidate, requestCode, verifyCode, submitPix };

type Ops = typeof refundOps;
type OpName = keyof Ops;
type OpResult<K extends OpName> = Awaited<ReturnType<Ops[K]>>;

/** True when this process has no service key and must ask the Lovable deployment to run the operation. */
export function shouldUseBridge(
  env: Record<string, string | undefined> = readServerEnvMap([
    "SUPABASE_SERVICE_ROLE_KEY",
    "OTP_BRIDGE_SECRET",
  ]),
): boolean {
  return (
    !env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() && isBridgeSecretConfigured(env["OTP_BRIDGE_SECRET"])
  );
}

async function callBridge<K extends OpName>(
  operation: K,
  data: Parameters<Ops[K]>[0],
  bridgeEnv?: Record<"OTP_BRIDGE_URL" | "OTP_BRIDGE_SECRET", string | undefined>,
): Promise<OpResult<K>> {
  const url =
    bridgeEnv?.["OTP_BRIDGE_URL"]?.trim() ||
    readServerEnv("OTP_BRIDGE_URL") ||
    DEFAULT_OTP_BRIDGE_URL;
  const secret =
    bridgeEnv?.["OTP_BRIDGE_SECRET"]?.trim() || readServerEnv("OTP_BRIDGE_SECRET") || "";
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ operation, data }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    console.error(`[otp-bridge] sem resposta de ${url}`, e);
    throw new Error("Falha ao consultar o serviço de verificação");
  }
  if (!response.ok) {
    console.error(
      `[otp-bridge] ${operation} respondeu HTTP ${response.status}. Confira OTP_BRIDGE_SECRET e OTP_BRIDGE_URL.`,
    );
    throw new Error("Falha ao consultar o serviço de verificação");
  }
  return (await response.json()) as OpResult<K>;
}

/** Runs an operation locally, or through the bridge when the service key is absent (self-hosted copy). */
export async function runRefundOp<K extends OpName>(
  operation: K,
  data: Parameters<Ops[K]>[0],
): Promise<OpResult<K>> {
  const env = readServerEnvMap([
    "SUPABASE_SERVICE_ROLE_KEY",
    "OTP_BRIDGE_SECRET",
    "OTP_BRIDGE_URL",
  ]);
  if (shouldUseBridge(env)) return callBridge(operation, data, env);
  if (!env["SUPABASE_SERVICE_ROLE_KEY"]) {
    const secretLen = env["OTP_BRIDGE_SECRET"]?.length ?? 0;
    const reason =
      secretLen > 0 && secretLen < OTP_BRIDGE_MIN_SECRET_LENGTH
        ? `OTP_BRIDGE_SECRET curta (${secretLen} < ${OTP_BRIDGE_MIN_SECRET_LENGTH} chars)`
        : "OTP_BRIDGE_SECRET ausente";
    console.error(
      `[refund] nem SUPABASE_SERVICE_ROLE_KEY nem OTP_BRIDGE_SECRET configurados (${reason}; chaves visíveis no Worker env: ${listRuntimeEnvKeys().join(", ") || "nenhuma"}). Com wrangler dev, use --env-file .dev.vars.`,
    );
    throw new Error(
      "Serviço de consulta indisponível: configure OTP_BRIDGE_SECRET ou SUPABASE_SERVICE_ROLE_KEY no servidor.",
    );
  }
  const run = refundOps[operation] as (d: Parameters<Ops[K]>[0]) => Promise<OpResult<K>>;
  return run(data);
}
