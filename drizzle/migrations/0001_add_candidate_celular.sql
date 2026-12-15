alter table public.candidates add column celular text check (celular is null or celular ~ '^55[0-9]{11}$');
alter table public.candidates alter column email set default '';
comment on column public.candidates.celular is 'WhatsApp do candidato: 55 + DDD + numero, somente digitos. Destino do codigo de verificacao.';
comment on column public.candidates.email is 'Opcional desde a troca do codigo por WhatsApp; vazio quando a planilha nao traz e-mail.';