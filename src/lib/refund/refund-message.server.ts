// Ponto único de envio das mensagens do reembolso por WhatsApp.
// O envio depende da ligação com a Evolution API (servidor, instância e chave);
// enquanto ela não estiver configurada, nada é enviado e quem chama recebe { sent: false }.
import { CODE_TTL_MINUTES, formatBRL, formatDateBR } from "./validation";
import { SITE } from "@/lib/site-config";

type Base = { to: string | null; nome: string; valorCentavos: number };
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
        `Valor a devolver: ${formatBRL(m.valorCentavos)}`,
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
        `Valor: ${formatBRL(m.valorCentavos)}`,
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
        `Valor: ${formatBRL(m.valorCentavos)}`,
        `Chave PIX: ${m.pixMasked}`,
        "",
        `Dúvidas: ${SITE.contato.telefone}`,
      ].join("\n");
  }
}

export async function sendRefundMessage(message: RefundMessage): Promise<{ sent: boolean }> {
  if (!message.to) return { sent: false };
  buildRefundMessage(message);
  console.warn(`[refund-message] envio por WhatsApp não configurado; "${message.kind}" não enviado`);
  return { sent: false };
}
