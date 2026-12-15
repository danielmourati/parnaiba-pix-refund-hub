create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Own role or admin can read roles" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

create table public.admin_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  invited_by uuid,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.admin_invites to authenticated;
grant all on public.admin_invites to service_role;
alter table public.admin_invites enable row level security;
create policy "Admins manage invites" on public.admin_invites
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  total_rows integer not null default 0,
  inserted integer not null default 0,
  updated integer not null default 0,
  rejected integer not null default 0,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
grant select, insert, update on public.imports to authenticated;
grant all on public.imports to service_role;
alter table public.imports enable row level security;
create policy "Admins manage imports" on public.imports
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  cpf text not null unique check (cpf ~ '^[0-9]{11}$'),
  matricula text not null unique,
  nome text not null,
  email text not null,
  cargo text,
  valor_centavos integer not null check (valor_centavos > 0),
  import_id uuid references public.imports(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index candidates_import_id_idx on public.candidates (import_id);
grant select, insert, update, delete on public.candidates to authenticated;
grant all on public.candidates to service_role;
alter table public.candidates enable row level security;
create policy "Admins manage candidates" on public.candidates
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create sequence public.refund_protocol_seq;
grant usage, select on sequence public.refund_protocol_seq to service_role;

create table public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null unique references public.candidates(id) on delete restrict,
  protocolo text not null unique default ('RB' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.refund_protocol_seq')::text, 6, '0')),
  status text not null default 'solicitado' check (status in ('solicitado', 'pago')),
  pix_key_type text not null check (pix_key_type in ('cpf', 'email', 'celular', 'aleatoria')),
  pix_key text not null,
  declarou_titularidade boolean not null,
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at date,
  paid_by uuid
);
create index refund_requests_status_idx on public.refund_requests (status, requested_at desc);
grant select, update on public.refund_requests to authenticated;
grant all on public.refund_requests to service_role;
alter table public.refund_requests enable row level security;
create policy "Admins read requests" on public.refund_requests
  for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update requests" on public.refund_requests
  for update to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));

create table public.verification_codes (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  used_at timestamptz,
  session_token_hash text,
  session_expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index verification_codes_candidate_idx on public.verification_codes (candidate_id, created_at desc);
grant all on public.verification_codes to service_role;
alter table public.verification_codes enable row level security;

create or replace function public.refund_stats()
returns table (
  candidatos bigint,
  candidatos_valor bigint,
  pedidos bigint,
  pedidos_valor bigint,
  pagos bigint,
  pagos_valor bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    (select count(*) from public.candidates),
    (select coalesce(sum(valor_centavos), 0) from public.candidates),
    (select count(*) from public.refund_requests r where r.status = 'solicitado'),
    (select coalesce(sum(c.valor_centavos), 0) from public.refund_requests r join public.candidates c on c.id = r.candidate_id where r.status = 'solicitado'),
    (select count(*) from public.refund_requests r where r.status = 'pago'),
    (select coalesce(sum(c.valor_centavos), 0) from public.refund_requests r join public.candidates c on c.id = r.candidate_id where r.status = 'pago')
$$;
revoke execute on function public.refund_stats() from public, anon;
grant execute on function public.refund_stats() to authenticated, service_role;