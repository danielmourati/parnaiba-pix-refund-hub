# Plataforma de reembolso das inscrições do concurso — Parnaíba-PI

## Objetivo

Um site público onde o candidato do concurso cancelado consulta sua inscrição, confirma a identidade por um código enviado ao e-mail do cadastro e informa a chave PIX para receber a devolução. Uma área restrita permite à equipe da prefeitura carregar os candidatos por planilha e acompanhar os pedidos até o pagamento.

## Caminho do candidato

```text
Página inicial ─ busca por CPF ou matrícula
        │
        ▼
Modal com o resultado (nome e e-mail parcialmente ocultos, valor a devolver, situação)
        │  botão "Solicitar reembolso"
        ▼
E-mail com as informações do processo + código de 6 dígitos
        │
        ▼
Modal pede o código ─► dados completos + formulário da chave PIX
        │
        ▼
Confirmação com número de protocolo ─► situação "Pedido recebido"
        │  (equipe marca como pago)
        ▼
E-mail de aviso de pagamento ─► situação "Pago" na consulta
```

1. **Página inicial**: cabeçalho com a marca da prefeitura, texto curto explicando o cancelamento e a devolução, campo de busca em destaque (CPF ou número de matrícula), passos numerados "como funciona", perguntas frequentes, contato de atendimento e aviso de LGPD.
2. **Resultado da busca (modal)**: mostra apenas o suficiente para o candidato se reconhecer — nome e e-mail com trechos ocultos (ex.: `Ma*** S***`, `ma***@gmail.com`), valor e situação do pedido. Se não houver inscrição apta, mensagem clara com o contato da prefeitura.
3. **Solicitar reembolso**: envia o código ao e-mail do cadastro. O modal passa a pedir o código, com opção de reenviar após 60 segundos e o aviso "Não tem mais acesso a este e-mail? Procure a prefeitura", com o contato.
4. **Código de verificação**: 6 dígitos, vale 15 minutos, no máximo 5 tentativas erradas; depois disso é preciso pedir outro.
5. **Dados bancários**: após o código, o candidato vê seus dados completos e informa o tipo de chave (CPF, e-mail, celular ou aleatória) e a chave, digitada duas vezes. Deve marcar a declaração de que a conta é de sua titularidade. Cada tipo de chave tem conferência de formato; chave CPF precisa ser o CPF da inscrição.
6. **Confirmação**: tela com protocolo, resumo e prazo informado pela prefeitura. Um pedido por inscrição; enquanto não estiver pago, o candidato pode corrigir a chave repetindo a verificação por código.
7. **Consulta posterior**: a mesma busca mostra o andamento — "Aguardando pedido", "Pedido recebido" ou "Pago em dd/mm/aaaa".

## Área restrita da prefeitura

- **Entrada** com e-mail e senha, em endereço separado. Não há cadastro aberto: as contas da equipe são criadas por convite, a primeira com o e-mail que você indicar.
- **Candidatos**: envio de arquivo .xlsx ou .csv com pré-visualização antes de gravar, apontando linhas com problema (CPF inválido, e-mail vazio, valor ausente, duplicados). Reenviar a planilha atualiza quem já existe pelo CPF, sem apagar pedidos feitos. Histórico dos envios.
- **Pedidos**: lista com busca e filtro por situação, totais (aptos, pedidos, pagos, valor), detalhe de cada pedido com a chave PIX.
- **Baixar em planilha**: pedidos filtrados com nome, CPF, matrícula, valor, tipo de chave e chave, para a tesouraria.
- **Marcar como pago**: individual ou vários de uma vez, com data; registra quem marcou. Dispara o e-mail de aviso ao candidato.

## E-mails

- **Código de verificação**: nome do candidato, identificação do processo (concurso, motivo da devolução, valor), o código em destaque, validade e aviso de que a prefeitura nunca pede senha de banco.
- **Pedido recebido**: protocolo e resumo, com a chave PIX parcialmente oculta.
- **Pagamento realizado**: valor, data e chave de destino parcialmente oculta.

Para esses e-mails saírem, é preciso configurar um domínio próprio da prefeitura como remetente; hoje o projeto não tem nenhum. Esse é o primeiro passo da construção e sem ele o código não chega ao candidato.

## Visual

- Estrutura no modelo do portal do FUNDEF do Piauí: faixa institucional no topo, busca como elemento principal, passos numerados e avisos oficiais. Não consegui abrir esse site daqui (ele não respondeu), então sigo esse padrão; uma captura de tela permite ajustar com fidelidade.
- Identidade de Parnaíba conforme o site de precatórios: azul institucional da marca, tela dividida com fotografia nas páginas de entrada, tipografia limpa, aviso de cookies/LGPD e rodapé com o crédito do órgão.
- Todo o texto em português, pensado primeiro para celular.

## Proteção dos dados

- Nenhum dado de candidato fica legível diretamente pelo navegador: busca, código e pedido passam sempre pelo servidor.
- A busca devolve só dados parcialmente ocultos; dados completos e a etapa do PIX exigem o código do e-mail.
- Código guardado de forma irreversível, de uso único, com validade e limite de tentativas.
- Só contas da equipe com papel de administrador acessam candidatos, pedidos e chaves PIX.
- Página de política de privacidade com finalidade, dados tratados e contato do encarregado.

## O que preciso de você

1. O domínio da prefeitura para o envio dos e-mails (pedido no início da construção).
2. Um modelo da planilha, ou a lista das colunas. Parto de: nome, CPF, matrícula, e-mail, cargo, valor.
3. Brasão/logo oficial de Parnaíba em arquivo, e o nome do órgão responsável.
4. Textos oficiais: nome e número do concurso, ato de cancelamento, prazo para pedir e para pagar, contato de atendimento.
5. E-mail da primeira pessoa da equipe que terá acesso à área restrita.

Enquanto não chegarem, uso textos de exemplo claramente marcados e um logo provisório.

## Detalhes técnicos

- **Backend**: Lovable Cloud (banco de dados, autenticação da equipe, funções de servidor do TanStack Start).
- **Tabelas**:
  - `candidates`: cpf (único), matricula (único), nome, email, cargo, valor, import_id.
  - `refund_requests`: candidate_id (único), protocolo, status (`aguardando_pix`, `solicitado`, `pago`), pix_key_type, pix_key, declarou_titularidade, requested_at, paid_at, paid_by.
  - `verification_codes`: candidate_id, code_hash, expires_at, attempts, used_at.
  - `imports`: arquivo, total, inseridos, atualizados, rejeitados, enviado por, data.
  - `user_roles` com função `has_role` para o papel `admin`.
- **RLS**: sem nenhuma política para visitantes; `candidates`, `refund_requests`, `imports` legíveis e graváveis só por `admin`; `verification_codes` sem acesso por cliente algum.
- **Funções de servidor públicas** (validam entrada com zod e usam o cliente de serviço): `searchCandidate` (resposta mascarada), `requestCode`, `verifyCode` (emite sessão curta em cookie assinado, ligada ao candidato), `submitPix` (exige essa sessão).
- **Funções de servidor da equipe** (exigem sessão e papel `admin`): importar linhas, listar/filtrar pedidos, exportar, marcar como pago.
- **Planilha**: leitura de .xlsx/.csv no navegador para a pré-visualização; validação repetida no servidor antes de gravar em lotes.
- **E-mail**: modelos React Email (`codigo-verificacao`, `pedido-recebido`, `pagamento-realizado`) enviados pelo servidor; código e comprovantes marcados como essenciais; chave de idempotência derivada do id do código ou do pedido.
- **Testes**: validação de CPF, validação de cada tipo de chave PIX, regra de validade/tentativas do código, mascaramento de nome e e-mail.
- **Rotas**: `/` (consulta), `/privacidade`, `/admin/entrar`, `/admin` (pedidos), `/admin/candidatos` (envio de planilha).

## Ideias opcionais

- Comprovante do pedido em PDF para o candidato baixar.
- Registro de auditoria de cada ação da equipe.
- Correção do e-mail do candidato pela equipe, após conferência de documentos.
- Exportação no formato de remessa aceito pelo banco da prefeitura.
