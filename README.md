# Parnaiba Pix Refund Hub

planejar implementação de plataforma web de consulta de dados de inscritos em concurso onde o mesmo cancelado pelo município e a gestão decidiu devolver os valores de cada candidato inscrito via PIX. o banco de dados com os candidatos aptos a receber será povoado com arquivo .xlsx ou .csv e haverá um busca por CPF ou número de matricula e ao encontrar, o usuário poderá solicitar o reembolso no proprio modal e um e-mail será enviado para o e-mail vinculado no cadastro. no corpo do e-mail que será enviado, o candidato será verá as informações do processo em curso e um código de verificação será apresentado para que seja usado na plataforma e assim continuar o pedido, informando dados pertinentes aos dados bancários (chave PIX preferencial).
como modelo de layout, vamos nos inpirar nas soluções do estado do Piauí [https://fundef.seduc.pi.gov.br/], porém com a identidade visual de Parnaíba PI [https://precatoriosparnaiba.com.br/login]

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://parnaiba-pix-refund-hub.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/0f727d53-03fc-4f94-acff-d7761de8cb75).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Endereço público no servidor próprio

As chamadas protegidas validam a origem do navegador, inclusive quando um proxy encaminha a requisição para um endereço interno. O endereço atual da cópia própria é aceito por padrão. Para usar outro domínio ou porta, defina `APP_PUBLIC_ORIGIN` no ambiente do servidor, com protocolo, endereço e porta (se houver), sem caminho nem barra final, e reinicie o processo da aplicação. Exemplo para o endereço atual:

```sh
APP_PUBLIC_ORIGIN=http://2.25.246.246
```

O proxy deve preservar o cabeçalho `Host` do endereço público. A proteção contra chamadas de outros sites e a validação da conta e do papel de administrador permanecem ativas. Se a verificação falhar, a tela permite tentar novamente ou sair para fazer uma nova entrada; o servidor registra falhas de origem sem expor credenciais.

Se a tela da equipe mostrar "Não foi possível verificar seu acesso", ela informa a causa e um detalhe técnico: endereço não reconhecido (ajuste `APP_PUBLIC_ORIGIN`; aceita mais de um endereço separado por vírgula), variáveis `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` ausentes no ambiente de execução do servidor (as `VITE_*` só valem na compilação), sessão não aceita ou falha de conexão.
