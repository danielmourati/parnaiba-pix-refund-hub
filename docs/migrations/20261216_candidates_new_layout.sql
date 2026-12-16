-- Migration: Adequação da tabela public.candidates ao novo layout oficial (11 colunas)
-- Layout CSV (; UTF-8):
--   edital;matricula;nome;documento_rg;cpf;celular;celular_secundario;email;cargo;status_isencao;valor
-- Execute no SQL Editor do Supabase (ou via Lovable) antes de importar a nova planilha.

BEGIN;

-- 1. Novas colunas na tabela public.candidates
ALTER TABLE public.candidates ADD COLUMN IF NOT EXISTS edital TEXT;
ALTER TABLE public.candidates ADD COLUMN IF NOT EXISTS documento_rg TEXT;
ALTER TABLE public.candidates ADD COLUMN IF NOT EXISTS celular_secundario TEXT;
ALTER TABLE public.candidates ADD COLUMN IF NOT EXISTS status_isencao TEXT;
ALTER TABLE public.candidates ADD COLUMN IF NOT EXISTS valor NUMERIC(10, 2);

-- Garante edital não nulo (default '') para o índice único composto funcionar com ON CONFLICT (edital, matricula)
UPDATE public.candidates SET edital = '' WHERE edital IS NULL;
ALTER TABLE public.candidates ALTER COLUMN edital SET DEFAULT '';
ALTER TABLE public.candidates ALTER COLUMN edital SET NOT NULL;

-- 2. Torna cpf e valor_centavos opcionais (nullable) e ajusta constraints de CHECK
ALTER TABLE public.candidates ALTER COLUMN cpf DROP NOT NULL;
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_cpf_check;
ALTER TABLE public.candidates
  ADD CONSTRAINT candidates_cpf_check CHECK (cpf IS NULL OR cpf ~ '^[0-9]{11}$');

ALTER TABLE public.candidates ALTER COLUMN valor_centavos DROP NOT NULL;
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_valor_centavos_check;
ALTER TABLE public.candidates
  ADD CONSTRAINT candidates_valor_centavos_check CHECK (valor_centavos IS NULL OR valor_centavos >= 0);

-- 3. Remove constraints UNIQUE isoladas em cpf e matricula
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_cpf_key;
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_matricula_key;

-- 4. Cria constraint UNIQUE composta em (edital, matricula)
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_edital_matricula_key;
ALTER TABLE public.candidates
  ADD CONSTRAINT candidates_edital_matricula_key UNIQUE (edital, matricula);

-- 5. Índices de busca em documento_rg, cpf e matricula
CREATE INDEX IF NOT EXISTS candidates_documento_rg_idx ON public.candidates (documento_rg);
CREATE INDEX IF NOT EXISTS candidates_documento_rg_digits_idx
  ON public.candidates (regexp_replace(coalesce(documento_rg, ''), '\D', '', 'g'));
CREATE INDEX IF NOT EXISTS candidates_cpf_idx ON public.candidates (cpf);
CREATE INDEX IF NOT EXISTS candidates_matricula_idx ON public.candidates (matricula);

COMMENT ON COLUMN public.candidates.edital IS 'Edital do seletivo (ex: 001/2026 (SEDUC), 002/2026 (SEDESC)). Chave composta com matricula.';
COMMENT ON COLUMN public.candidates.documento_rg IS 'Documento RG conforme cadastro original.';
COMMENT ON COLUMN public.candidates.celular_secundario IS 'Telefone/celular secundário do candidato (opcional).';
COMMENT ON COLUMN public.candidates.status_isencao IS 'Situação do pedido de isenção (ex: Não solicitou, INDEFERIDO, CANCELADO).';
COMMENT ON COLUMN public.candidates.valor IS 'Valor da taxa em reais (opcional, espelhado em valor_centavos quando informado).';

COMMIT;
