-- Racha — 0007: batimento cardíaco pra o plano grátis do Supabase não pausar o projeto.
-- Rodar uma vez no SQL Editor. É seguro rodar de novo.
--
-- O workflow .github/workflows/supabase-keepalive.yml chama `ping()` pela API REST (chave anon pública)
-- várias vezes por dia. A função GRAVA a hora do último ping numa linha só: uma escrita de verdade no banco,
-- que conta como atividade com mais segurança do que uma leitura que volta vazia por causa do RLS.

create table if not exists public.keep_alive (
  id         int primary key default 1 check (id = 1),   -- sempre uma linha só
  pinged_at  timestamptz not null default now(),
  pings      bigint not null default 0
);
insert into public.keep_alive (id) values (1) on conflict (id) do nothing;
alter table public.keep_alive enable row level security;
drop policy if exists keep_alive_read on public.keep_alive;
create policy keep_alive_read on public.keep_alive for select using (true);   -- leitura pública: só tem a hora do ping

-- Escrita só por esta função (security definer); ninguém escreve na tabela direto.
create or replace function public.ping()
returns timestamptz
language sql
security definer
set search_path = public
as $$
  update public.keep_alive set pinged_at = now(), pings = pings + 1 where id = 1 returning pinged_at;
$$;
revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
