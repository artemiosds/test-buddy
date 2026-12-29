-- Fase 7 (28/12/2026) — Modelos de relatório salvos por usuário.
-- Migration ADITIVA: cria tabela nova, não altera nem apaga dado existente.
-- Cada usuário só enxerga/cria/altera os próprios modelos (RLS por auth.uid()).
-- Exclusão na tela é lógica (deleted_at); não há policy de DELETE.
-- Reversão: drop table public.relatorio_modelos; (tabela nova, sem dependência
-- de dados do sistema; modelos salvos seriam perdidos na reversão).

create table if not exists public.relatorio_modelos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references public.usuarios(id),
  tela text not null default 'relatorios-frequencias',
  nome text not null check (char_length(btrim(nome)) between 2 and 80),
  configuracao jsonb not null default '{}'::jsonb
    check (jsonb_typeof(configuracao) = 'object'),
  favorito boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists relatorio_modelos_usuario_tela_idx
  on public.relatorio_modelos (usuario_id, tela, atualizado_em desc)
  where deleted_at is null;

alter table public.relatorio_modelos enable row level security;
alter table public.relatorio_modelos force row level security;

drop policy if exists relatorio_modelos_select_own on public.relatorio_modelos;
create policy relatorio_modelos_select_own
  on public.relatorio_modelos for select to authenticated
  using (usuario_id = auth.uid());

drop policy if exists relatorio_modelos_insert_own on public.relatorio_modelos;
create policy relatorio_modelos_insert_own
  on public.relatorio_modelos for insert to authenticated
  with check (usuario_id = auth.uid());

drop policy if exists relatorio_modelos_update_own on public.relatorio_modelos;
create policy relatorio_modelos_update_own
  on public.relatorio_modelos for update to authenticated
  using (usuario_id = auth.uid())
  with check (usuario_id = auth.uid());

-- Sem policy de DELETE de propósito: remover modelo = deleted_at (update).
grant select, insert, update on public.relatorio_modelos to authenticated;
