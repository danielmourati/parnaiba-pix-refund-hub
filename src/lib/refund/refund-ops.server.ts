import { z } from "zod";
import {
  findCandidate,
  findCandidates,
  findRequest,
  generateCode,
  generateToken,
  hashCode,
  sha256Hex,
  supabaseAdmin,
} from "./refund.server";
import { listRuntimeEnvKeys, readServerEnv, readServerEnvMap } from "@/lib/server-env";
import {
  collectNormalizedPhones,
  isEvolutionConfigured,
  sendRefundMessageWithFallback,
  type RefundMessage,
} from "./refund-message.server";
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
  isIsencaoDeferida,
  maskCelular,
  maskCpf,
  maskName,
  maskPixKey,
  maskRg,
  validatePixKey,
  type PixKeyType,
} from "./validation";

export type RefundStatus = "sem_pedido" | "solicitado" | "pago";

type QueryData = z.infer<typeof queryInput>;

async function searchCandidate(data: QueryData) {
  const matches = await findCandidates(data.query, data.edital);
  if (matches.length === 0) return { found: false as const, multiple: false as const };
  if (matches.length > 1) {
    const sorted = [...matches].sort(
      (a, b) => a.edital.localeCompare(b.edital) || a.matricula.localeCompare(b.matricula),
    );
    return {
      found: false as const,
      multiple: true as const,
      choices: sorted.map((c) => ({
        edital: c.edital,
        matricula: c.matricula,
        nome: maskName(c.nome),
        cargo: c.cargo,
        isExempt: isIsencaoDeferida(c.status_isencao),
      })),
    };
  }
  const candidate = matches[0]!;
  const request = await findRequest(candidate.id);
  const status: RefundStatus = !request
    ? "sem_pedido"
    : request.status === "pago"
      ? "pago"
      : "solicitado";
  const isExempt = isIsencaoDeferida(candidate.status_isencao);
  const phones = collectNormalizedPhones([candidate.celular, candidate.celular_secundario]);
  return {
    found: true as const,
    edital: candidate.edital,
    matricula: candidate.matricula,
    nome: maskName(candidate.nome),
    cargo: candidate.cargo,
    cpf: maskCpf(candidate.cpf),
    documentoRg: maskRg(candidate.documento_rg),
    statusIsencao: candidate.status_isencao,
    isExempt,
    eligibleForRefund: !isExempt,
    isento: isExempt,
    celular: maskCelular(phones[0] ?? candidate.celular ?? candidate.celular_secundario),
    celularSecundario: phones[1] ? maskCelular(phones[1]) : null,
    valorCentavos: candidate.valor_centavos,
    status,
    protocolo: request?.protocolo ?? null,
    paidAt: request?.paid_at ?? null,
  };
}

type OpOptions = { deferWhatsApp?: boolean };

type PendingWhatsAppDelivery = {
  codeId?: string;
  message: RefundMessage;
  fallbackTo?: string[];
};

async function requestCode(data: QueryData, opts?: OpOptions) {
  const candidate = await findCandidate(data.query, data.edital);
  if (!candidate) return { ok: false as const, reason: "not_found" as const };
  const request = await findRequest(candidate.id);
  if (request?.status === "pago") return { ok: false as const, reason: "already_paid" as const };
  if (isIsencaoDeferida(candidate.status_isencao)) {
    return { ok: false as const, reason: "exempt" as const };
  }
  const phoneTargets = collectNormalizedPhones([candidate.celular, candidate.celular_secundario]);
  const [primaryPhone, ...fallbackPhones] = phoneTargets;
  if (!primaryPhone) return { ok: false as const, reason: "no_phone" as const };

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

  const message: RefundMessage = {
    kind: "codigo",
    to: primaryPhone,
    nome: candidate.nome,
    code,
    valorCentavos: candidate.valor_centavos,
  };
  if (opts?.deferWhatsApp) {
    return {
      ok: true as const,
      celular: maskCelular(primaryPhone),
      usedFallback: false,
      validMinutes: CODE_TTL_MINUTES,
      pendingMessage: {
        codeId: row.id,
        message,
        ...(fallbackPhones.length > 0 ? { fallbackTo: fallbackPhones } : {}),
      } satisfies PendingWhatsAppDelivery,
    };
  }

  const sent = await sendRefundMessageWithFallback(message, fallbackPhones);
  if (!sent.sent) {
    await supabaseAdmin.from("verification_codes").delete().eq("id", row.id);
    if (sent.reason === "not_whatsapp" || sent.reason === "invalid_number") {
      return {
        ok: false as const,
        reason: "not_whatsapp" as const,
        triedFallback: sent.triedCount > 1,
      };
    }
    return { ok: false as const, reason: "whatsapp_unavailable" as const };
  }
  return {
    ok: true as const,
    celular: maskCelular(sent.deliveredTo),
    usedFallback: sent.usedFallback,
    validMinutes: CODE_TTL_MINUTES,
  };
}

async function verifyCode(data: z.infer<typeof verifyCodeInput>) {
  const candidate = await findCandidate(data.query, data.edital);
  if (!candidate) return { ok: false as const, reason: "invalid" as const, remaining: 0 };
  if (isIsencaoDeferida(candidate.status_isencao)) {
    return { ok: false as const, reason: "exempt" as const, remaining: 0 };
  }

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
      edital: candidate.edital,
      nome: candidate.nome,
      cpf: candidate.cpf,
      documentoRg: candidate.documento_rg,
      matricula: candidate.matricula,
      celular: candidate.celular ? formatCelular(candidate.celular) : "",
      cargo: candidate.cargo,
      statusIsencao: candidate.status_isencao,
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

async function submitPix(data: z.infer<typeof submitPixInput>, opts?: OpOptions) {
  const candidate = await findCandidate(data.query, data.edital);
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
  if (isIsencaoDeferida(candidate.status_isencao)) {
    return {
      ok: false as const,
      error:
        "Este candidato obteve deferimento no pedido de isenção da taxa de inscrição e não tem direito ao reembolso.",
    };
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

  const phoneTargets = collectNormalizedPhones([candidate.celular, candidate.celular_secundario]);
  const [primaryPhone, ...fallbackPhones] = phoneTargets;
  const message: RefundMessage = {
    kind: "pedido",
    to: primaryPhone ?? candidate.celular,
    nome: candidate.nome,
    protocolo,
    pixMasked: maskPixKey(pix.key),
    valorCentavos: candidate.valor_centavos,
  };
  if (opts?.deferWhatsApp) {
    return {
      ok: true as const,
      protocolo,
      valorCentavos: candidate.valor_centavos,
      pixMasked: maskPixKey(pix.key),
      pendingMessage: {
        message,
        ...(fallbackPhones.length > 0 ? { fallbackTo: fallbackPhones } : {}),
      } satisfies PendingWhatsAppDelivery,
    };
  }

  try {
    await sendRefundMessageWithFallback(message, fallbackPhones);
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

/** Deletes an unused verification_codes row when local WhatsApp delivery fails on the self-hosted copy. */
export async function rollbackVerificationCode(codeId: string): Promise<void> {
  await supabaseAdmin.from("verification_codes").delete().eq("id", codeId).is("used_at", null);
}

/** The candidate operations, run against the database with the service client. */
export const refundOps = { searchCandidate, requestCode, verifyCode, submitPix };

type Ops = typeof refundOps;
type OpName = keyof Ops;
type StripPending<T> = T extends { pendingMessage?: unknown } ? Omit<T, "pendingMessage"> : T;
type OpResult<K extends OpName> = StripPending<Awaited<ReturnType<Ops[K]>>>;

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

async function postBridge(url: string, secret: string, payload: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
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
  const deferWhatsApp =
    (operation === "requestCode" || operation === "submitPix") && isEvolutionConfigured();
  if (operation === "requestCode" && !deferWhatsApp) {
    console.warn(
      `[otp-bridge] Evolution API não configurada localmente na VPS (chaves visíveis: ${listRuntimeEnvKeys().join(", ") || "nenhuma"}); solicitando envio remoto.`,
    );
  }
  let response: Response;
  try {
    response = await postBridge(
      url,
      secret,
      deferWhatsApp ? { operation, data, deferWhatsApp: true } : { operation, data },
    );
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
  const raw = (await response.json()) as Record<string, unknown>;
  const pending = raw["pendingMessage"] as PendingWhatsAppDelivery | undefined;
  if (!pending) {
    if (
      deferWhatsApp &&
      operation === "requestCode" &&
      raw["ok"] === false &&
      raw["reason"] === "whatsapp_unavailable"
    ) {
      console.error(
        `[otp-bridge] ${url} ignorou deferWhatsApp=true e retornou whatsapp_unavailable. Publique a versão mais recente no Lovable para atualizar /api/public/otp-bridge.`,
      );
    }
    return raw as OpResult<K>;
  }

  const { pendingMessage: _discard, ...publicResult } = raw;
  if (operation === "requestCode") {
    const sent = await sendRefundMessageWithFallback(pending.message, pending.fallbackTo);
    if (!sent.sent) {
      if (pending.codeId) {
        await postBridge(url, secret, {
          operation: "rollbackCode",
          data: { codeId: pending.codeId },
        }).catch(() => {});
      }
      if (sent.reason === "not_whatsapp" || sent.reason === "invalid_number") {
        return {
          ok: false,
          reason: "not_whatsapp",
          triedFallback: sent.triedCount > 1,
        } as OpResult<K>;
      }
      return { ok: false, reason: "whatsapp_unavailable" } as OpResult<K>;
    }
    return {
      ...publicResult,
      celular: maskCelular(sent.deliveredTo),
      usedFallback: sent.usedFallback,
    } as OpResult<K>;
  }

  if (operation === "submitPix") {
    try {
      await sendRefundMessageWithFallback(pending.message, pending.fallbackTo);
    } catch (e) {
      console.error("[refund] falha ao enviar mensagem de pedido recebido", e);
    }
  }
  return publicResult as OpResult<K>;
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
