// Ponto único de envio dos e-mails do reembolso.
// O envio depende do domínio de e-mail da prefeitura; enquanto ele não estiver
// configurado, nada é enviado e quem chama recebe { sent: false }.

export type RefundEmail =
  | { kind: "codigo"; to: string; nome: string; code: string; valorCentavos: number; eventId: string }
  | { kind: "pedido"; to: string; nome: string; protocolo: string; pixMasked: string; valorCentavos: number; eventId: string }
  | { kind: "pagamento"; to: string; nome: string; protocolo: string; pixMasked: string; valorCentavos: number; paidAt: string; eventId: string };

export async function sendRefundEmail(email: RefundEmail): Promise<{ sent: boolean }> {
  console.warn(`[refund-email] domínio de e-mail não configurado; "${email.kind}" não enviado`);
  return { sent: false };
}
