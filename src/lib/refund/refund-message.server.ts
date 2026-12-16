// Ponto único de envio das mensagens do reembolso por WhatsApp via Evolution API.
// Requer EVOLUTION_API_URL, EVOLUTION_INSTANCE e EVOLUTION_API_KEY no servidor;
// se não estiverem configuradas, nada é enviado e quem chama recebe { sent: false }.
import { CODE_TTL_MINUTES, formatDateBR, formatOptionalBRL, normalizeCelular } from "./validation";
import { readServerEnv } from "@/lib/server-env";
import { SITE } from "@/lib/site-config";

const EVOLUTION_TIMEOUT_MS = 10_000;

type EvolutionConfig = {
  url: string;
  instance: string;
  apiKey: string;
};

function getEvolutionConfig(): EvolutionConfig | null {
  const rawUrl = readServerEnv("EVOLUTION_API_URL");
  const instance = readServerEnv("EVOLUTION_INSTANCE");
  const apiKey = readServerEnv("EVOLUTION_API_KEY");
  if (!rawUrl || !instance || !apiKey) return null;
  return {
    url: rawUrl.replace(/\/+$/, ""),
    instance,
    apiKey,
  };
}

/** True when this server has Evolution API credentials to send WhatsApp messages directly. */
export function isEvolutionConfigured(): boolean {
  return getEvolutionConfig() !== null;
}

type Base = { to: string | null; nome: string; valorCentavos: number | null };
export type RefundMessage =
  | (Base & { kind: "codigo"; code: string })
  | (Base & { kind: "pedido"; protocolo: string; pixMasked: string })
  | (Base & { kind: "pagamento"; protocolo: string; pixMasked: string; paidAt: string });

/** Texto da mensagem, no formato do WhatsApp (*negrito*). */
export function buildRefundMessage(m: RefundMessage): string {
  const primeiroNome = m.nome.trim().split(/\s+/)[0] ?? "";
  const cabecalho = `*${SITE.orgao}*\nReembolso de inscrição — ${SITE.concursoCurto}`;
  switch (m.kind) {
    case "codigo":
      return [
        cabecalho,
        "",
        `Olá, ${primeiroNome}. Seu código de verificação é *${m.code}*.`,
        `Ele vale por ${CODE_TTL_MINUTES} minutos e deve ser digitado somente na plataforma de reembolso.`,
        "",
        `Valor a devolver: ${formatOptionalBRL(m.valorCentavos)}`,
        `Previsão de pagamento: ${SITE.prazoPagamento}`,
        "",
        "Não informe este código a ninguém. A prefeitura nunca pede senha ou código do banco.",
      ].join("\n");
    case "pedido":
      return [
        cabecalho,
        "",
        `Olá, ${primeiroNome}. Recebemos seu pedido de reembolso.`,
        `Protocolo: *${m.protocolo}*`,
        `Valor: ${formatOptionalBRL(m.valorCentavos)}`,
        `Chave PIX: ${m.pixMasked}`,
        `Previsão de pagamento: ${SITE.prazoPagamento}`,
        "",
        "Você pode acompanhar a situação consultando sua inscrição na plataforma.",
      ].join("\n");
    case "pagamento":
      return [
        cabecalho,
        "",
        `Olá, ${primeiroNome}. Seu reembolso foi pago em ${formatDateBR(m.paidAt)}.`,
        `Protocolo: *${m.protocolo}*`,
        `Valor: ${formatOptionalBRL(m.valorCentavos)}`,
        `Chave PIX: ${m.pixMasked}`,
        "",
        `Dúvidas: ${SITE.contato.telefone}`,
      ].join("\n");
  }
}

export type SendMessageFailureReason =
  "not_configured" | "invalid_number" | "not_whatsapp" | "unavailable";

export type SendMessageResult =
  { sent: true; number: string } | { sent: false; reason: SendMessageFailureReason };

export type FallbackSendResult =
  | { sent: true; deliveredTo: string; usedFallback: boolean }
  | { sent: false; reason: SendMessageFailureReason; triedCount: number };

function hasExistsFalse(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((item) => hasExistsFalse(item));
  const record = value as Record<string, unknown>;
  if (record["exists"] === false) return true;
  return Object.values(record).some((v) => hasExistsFalse(v));
}

export function classifyEvolutionFailure(
  status: number,
  detail: string,
): "not_whatsapp" | "unavailable" {
  if (status !== 400 && status !== 404 && status !== 422) return "unavailable";
  try {
    const parsed: unknown = JSON.parse(detail);
    if (hasExistsFalse(parsed)) return "not_whatsapp";
  } catch {
    // Resposta não-JSON; segue para verificação textual.
  }
  const lower = detail.toLowerCase();
  if (
    lower.includes('"exists":false') ||
    lower.includes('"exists": false') ||
    lower.includes("not on whatsapp") ||
    lower.includes("not registered") ||
    lower.includes("number not exists") ||
    lower.includes("invalid jid") ||
    lower.includes("número não existe") ||
    lower.includes("numero nao existe") ||
    lower.includes("não possui whatsapp") ||
    lower.includes("nao possui whatsapp")
  ) {
    return "not_whatsapp";
  }
  return "unavailable";
}

export function collectNormalizedPhones(phones: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of phones) {
    if (!raw) continue;
    const normalized = normalizeCelular(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export async function sendRefundMessage(message: RefundMessage): Promise<SendMessageResult> {
  if (!message.to) return { sent: false, reason: "invalid_number" };

  const number = normalizeCelular(message.to);
  if (!number) {
    console.warn(`[refund-message] número de destino inválido para "${message.kind}"`);
    return { sent: false, reason: "invalid_number" };
  }

  const config = getEvolutionConfig();
  if (!config) {
    console.warn(`[refund-message] Evolution API não configurada; "${message.kind}" não enviado`);
    return { sent: false, reason: "not_configured" };
  }

  const text = buildRefundMessage(message);
  const endpoint = `${config.url}/message/sendText/${encodeURIComponent(config.instance)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EVOLUTION_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: config.apiKey,
      },
      body: JSON.stringify({ number, text }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const rawBody = await response.text().catch(() => "");
      const reason = classifyEvolutionFailure(response.status, rawBody);
      console.error("[refund-message] Evolution API retornou erro", {
        kind: message.kind,
        status: response.status,
        reason,
        detail: rawBody.slice(0, 300),
      });
      return { sent: false, reason };
    }

    return { sent: true, number };
  } catch (error) {
    console.error("[refund-message] falha ao enviar mensagem via Evolution API", {
      kind: message.kind,
      error: error instanceof Error ? error.message : String(error),
    });
    return { sent: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envia a mensagem para o número principal e, caso não possua WhatsApp,
 * tenta automaticamente os números secundários cadastrados na inscrição.
 */
export async function sendRefundMessageWithFallback(
  message: RefundMessage,
  fallbackNumbers: Array<string | null | undefined> = [],
): Promise<FallbackSendResult> {
  const targets = collectNormalizedPhones([message.to, ...fallbackNumbers]);
  if (targets.length === 0) {
    return { sent: false, reason: "invalid_number", triedCount: 0 };
  }

  let sawNotWhatsapp = false;
  let lastReason: SendMessageFailureReason = "unavailable";

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    const res = await sendRefundMessage({ ...message, to: target });
    if (res.sent) {
      return { sent: true, deliveredTo: target, usedFallback: i > 0 };
    }
    lastReason = res.reason;
    if (res.reason === "not_configured" || res.reason === "unavailable") {
      return { sent: false, reason: res.reason, triedCount: i + 1 };
    }
    if (res.reason === "not_whatsapp") sawNotWhatsapp = true;
    if (i + 1 < targets.length) {
      console.warn(
        `[refund-message] contato ${i + 1}/${targets.length} não possui WhatsApp (${res.reason}); tentando próximo número cadastrado`,
      );
    }
  }

  return {
    sent: false,
    reason: sawNotWhatsapp ? "not_whatsapp" : lastReason,
    triedCount: targets.length,
  };
}
