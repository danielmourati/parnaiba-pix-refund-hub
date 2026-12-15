# Investigar e corrigir o carregamento do logo branco

## Resultado da investigação

- A captura enviada mostra o logo quebrado.
- `BrandLogo`, em `src/components/site-chrome.tsx`, importa o ponteiro `src/assets/logo-seduc-parnaiba-branco.webp.asset.json`.
- O endereço usado é `/__l5e/assets-v1/2733f881-f0da-4f4f-8148-f08e07b3c804/logo-seduc-parnaiba-branco.webp`. Essa imagem é entregue pelo CDN do Lovable; não precisa existir em `public/assets-v1/`.
- Nesta investigação, o navegador recebeu HTTP 200 e decodificou a imagem em 720 × 110 tanto na prévia quanto em `https://seduc-sedesc.lovable.app`. As capturas confirmam a marca visível.
- Uma consulta inicial por Python recebeu HTTP 403, inclusive na página principal publicada; consultas posteriores com curl e navegador receberam HTTP 200. Isso não confirma uma causa para a falha observada pelo usuário.

## Plano de execução

1. Verificar novamente o logo nas páginas de consulta, entrada da equipe e privacidade, incluindo recarregamento, no navegador em produção e na prévia. Registrar o endereço e o resultado de cada requisição de imagem.
2. Se a falha reaparecer, identificar se o problema é acesso ao CDN, referência incorreta ou arquivo ausente antes de alterar o projeto.
3. Se o objeto estiver ausente ou inválido, recuperar a imagem original, manter o WebP comprimido e criar um novo asset pelo CLI oficial. Atualizar somente a referência afetada, preservando o antigo asset para versões anteriores.
4. Se houver falha de entrega com o objeto íntegro, corrigir apenas o caminho ou configuração comprovadamente responsável. Não copiar o logo para `public/assets-v1/` como solução presumida.
5. Validar as páginas afetadas no navegador e conferir as verificações do projeto após qualquer alteração. Se todos os testes continuarem passando sem alteração, informar que a falha não foi reproduzida e solicitar, caso persista, o endereço exato e o erro da requisição no navegador afetado.

## Escopo

Preservar o layout, a compressão, o favicon e todas as regras do reembolso. Não alterar autenticação nem dados. Não publicar automaticamente; uma eventual correção de código só chega ao site publicado após publicação.
