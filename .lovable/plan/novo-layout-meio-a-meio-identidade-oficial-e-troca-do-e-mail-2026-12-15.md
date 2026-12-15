# Novo layout meio a meio, identidade oficial e troca do e-mail por WhatsApp

## Objetivo

Reestruturar a plataforma de reembolso com a tela dividida do modelo enviado, a cor oficial #0035A6, as marcas da Prefeitura e da SEDUC, as informações do comunicado oficial e a confirmação do candidato por código no WhatsApp, no lugar do e-mail.

## 1. Layout meio a meio

```text
+-------------------------------+-------------------------------+
|  [logo SEDUC + Prefeitura]    |                               |
|                               |   CPF ou número de matrícula  |
|  Devolução da taxa de         |   [______________________]    |
|  inscrição dos seletivos      |                               |
|  cancelados                   |   [ Consultar ]               |
|                               |                               |
|  Texto curto de orientação    |   Comunicado (caixa de aviso) |
|                               |                               |
|  faixa amarela fina           |   Área restrita · Privacidade |
+-------------------------------+-------------------------------+
   azul #0035A6                    branco
```

- A primeira tela ocupa a altura inteira: metade azul com a marca e o título, metade branca com a consulta, como no anexo 1.
- No celular as metades ficam uma sobre a outra, com a consulta logo abaixo do título.
- Do site oficial da prefeitura vêm: o azul como cor dominante, a faixa amarela fina de destaque, a marca branca sobre o azul e os botões arredondados.
- As seções "Como funciona", "Dúvidas frequentes" e "Atendimento" continuam abaixo, ao rolar a página, com visual mais enxuto.
- A tela de entrada da área restrita e a página de privacidade passam a usar a mesma divisão e as mesmas cores.
- A janela do resultado da consulta mantém o fluxo atual, só com as novas cores.

## 2. Cor e marcas

- #0035A6 vira a cor padrão de botões, links, painel e destaques; o amarelo fica só como detalhe.
- Logo SEDUC + Prefeitura (anexo 2) no painel azul em versão branca e, em azul, nas áreas claras.
- Brasão (anexo 3) como ícone do site na aba do navegador e ao salvar na tela do celular, recortado no escudo para ficar legível em tamanho pequeno.
- Todas as imagens reduzidas ao tamanho em que aparecem e comprimidas (poucos KB cada), com dimensões fixas para a página não "pular" ao carregar. O logo provisório em forma de escudo é removido.

## 3. Informações do comunicado

- Nome correto: Processos Seletivos Simplificados nº 001/2026 – SEDUC e nº 002/2026 – SEDESC, no lugar de "Concurso Público (exemplo)".
- O site descreve os seletivos como cancelados, conforme sua escolha.
- Novo bloco "Histórico" no aviso oficial e nas dúvidas: suspensão cautelar com base na Decisão Monocrática nº 040/2026 do TCE/PI (Processo TC nº 005.365/2026) e na Recomendação Jurídica nº 001/2026 da Procuradoria-Geral do Município; organizadora Passaporte PDH.
- Continuam como exemplo, por não constarem no documento: ato de cancelamento, prazos de pedido e de pagamento, telefone, e-mail, endereço e horário de atendimento.

## 4. Confirmação por WhatsApp no lugar do e-mail

Etapa A, feita agora:
- A planilha de inscritos passa a exigir a coluna de celular; o e-mail deixa de ser obrigatório.
- A prévia do envio da planilha aponta linhas com celular vazio ou inválido.
- O resultado da consulta mostra o celular parcialmente oculto, por exemplo (86) 9****-**12, e o botão passa a ser "Receber código no WhatsApp".
- Todos os textos que falam em e-mail (passos, dúvidas, janela do pedido, privacidade) passam a falar em WhatsApp.
- Candidato sem acesso ao número cadastrado continua orientado a procurar a prefeitura.
- As três mensagens ficam prontas: código de 6 dígitos com os dados do processo, pedido recebido com protocolo, e aviso de pagamento.
- A lista e a planilha de pedidos da equipe passam a trazer o celular.
- A entrada da equipe na área restrita continua por e-mail e senha.

Etapa B, a confirmar com você:
- Ligar o envio à Evolution API. Para isso preciso de três dados do seu servidor: endereço, nome da instância e chave de acesso, informados em formulário seguro.
- Depois de ligado, testo o envio real para um número seu.
- Enquanto a Etapa B não for feita, o botão do pedido avisa que o envio do código está indisponível, como acontece hoje.

## Detalhes técnicos

- `src/styles.css`: `--primary` e `--brand-deep` derivados de #0035A6 em oklch; ajuste de `--ring`, `--gradient-hero` e `--shadow-card`.
- `src/components/site-chrome.tsx`: remover `BrandMark` em SVG; novo componente de marca com as imagens; novo layout `SplitScreen` reutilizado em `src/routes/index.tsx` e `src/routes/admin.entrar.tsx`.
- Imagens: versões WebP reduzidas (logo azul e branco) enviadas como assets; `public/favicon.png` 64x64 e ícone 180x180 gerados do brasão; `head().links` em `src/routes/__root.tsx` atualizado e `public/favicon.svg` removido.
- `src/lib/site-config.ts`: nomes dos seletivos, histórico e organizadora.
- Banco: nova coluna `celular` (opcional no banco, exigida na importação) em `candidates`; `email` permanece, sem uso no fluxo do candidato. Nenhuma coluna removida.
- `src/lib/refund/validation.ts`: `celular` em `IMPORT_FIELDS` e nos obrigatórios, normalização para 55 + DDD + número, `maskPhone`; testes em `src/test/refund-validation.test.ts`.
- `src/lib/refund/refund-email.server.ts` substituído por `refund-message.server.ts` com `sendRefundMessage` como ponto único de envio; atualizar chamadas em `refund.functions.ts` e `admin.functions.ts` e a regra correspondente no AGENTS.md.
- Etapa B: chamada `POST {servidor}/message/sendText/{instância}` com a chave no cabeçalho, feita só no servidor; segredos guardados fora do código.
- Verificação: testes das regras, e navegador em tela larga e em celular para a consulta, o pedido e a área restrita.

## Ideias opcionais

- Coluna "seletivo" (SEDUC ou SEDESC) na planilha, para mostrar ao candidato e filtrar os pedidos.
- Link "Falar no WhatsApp" no atendimento.
