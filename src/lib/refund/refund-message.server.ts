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

export async function sendRefundMessage(message: RefundMessage): Promise<{ sent: boolean }> {
  if (!message.to) return { sent: false };

  const number = normalizeCelular(message.to);
  if (!number) {
    console.warn(`[refund-message] número de destino inválido para "${message.kind}"`);
    return { sent: false };
  }

  const config = getEvolutionConfig();
  if (!config) {
    console.warn(`[refund-message] Evolution API não configurada; "${message.kind}" não enviado`);
    return { sent: false };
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
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error("[refund-message] Evolution API retornou erro", {
        kind: message.kind,
        status: response.status,
        detail,
      });
      return { sent: false };
    }

    return { sent: true };
  } catch (error) {
    console.error("[refund-message] falha ao enviar mensagem via Evolution API", {
      kind: message.kind,
      error: error instanceof Error ? error.message : String(error),
    });
    return { sent: false };
  } finally {
    clearTimeout(timer);
  }
}
