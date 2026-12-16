# Roadmap

- [x] Corrigir e testar a verificação administrativa em hospedagem por IP, incluindo recarga, recuperação e bloqueio de origens externas.
- [x] Causa da falha de acesso da equipe no servidor próprio: `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` ausentes no ambiente de execução; agora vêm da compilação quando faltam.
- [ ] Definir `OTP_BRIDGE_SECRET` no ambiente do servidor próprio (mesmo valor salvo no Lovable) e reiniciar: a consulta pública e o código passam a ser executados pelo Lovable Cloud em `/api/public/otp-bridge`. O primeiro acesso de novos convidados da equipe ainda depende da chave de serviço e deve ser feito pelo endereço Lovable.
- [ ] Atualizar a cópia no servidor próprio com as correções dos logos e do acesso administrativo: aguarda nova implantação pelo usuário; o servidor não está acessível daqui. Ao mudar de endereço, definir `APP_PUBLIC_ORIGIN` com a origem pública exata.
- [x] Ligar o envio por WhatsApp à Evolution API (código, pedido recebido, pagamento) em `src/lib/refund/refund-message.server.ts`.
- [x] Validar em produção que `/api/public/otp-bridge` aceita `deferWhatsApp: true` e devolve a mensagem pendente sem chamar o WhatsApp.
- [ ] Trocar os textos de exemplo (ato de cancelamento, prazos, telefone, e-mail, endereço e horário) pelos oficiais em `src/lib/site-config.ts`: aguarda envio pelo usuário.
