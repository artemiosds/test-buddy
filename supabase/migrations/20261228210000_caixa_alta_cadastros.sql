-- Padronização em caixa alta (Artemio, 28/12/2026): nome, unidade, setor
-- e cargo/função gravados em CAIXA ALTA ao salvar. Só gravações futuras:
-- nenhum registro existente é reescrito em massa por esta migration.
-- Reversível: drop trigger/function (DOWN no fim, comentado).

create or replace function public.tg_caixa_alta_nome()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.nome is not null then
    new.nome := upper(regexp_replace(btrim(new.nome), '\s+', ' ', 'g'));
  end if;
  return new;
end;
$$;

create or replace function public.tg_caixa_alta_profissional()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.nome_completo is not null then
    new.nome_completo := upper(regexp_replace(btrim(new.nome_completo), '\s+', ' ', 'g'));
  end if;
  if new.nome_social is not null then
    new.nome_social := upper(regexp_replace(btrim(new.nome_social), '\s+', ' ', 'g'));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_caixa_alta_unidades on public.unidades;
create trigger trg_caixa_alta_unidades
  before insert or update of nome on public.unidades
  for each row execute function public.tg_caixa_alta_nome();

drop trigger if exists trg_caixa_alta_setores on public.setores;
create trigger trg_caixa_alta_setores
  before insert or update of nome on public.setores
  for each row execute function public.tg_caixa_alta_nome();

drop trigger if exists trg_caixa_alta_cargos on public.cargos;
create trigger trg_caixa_alta_cargos
  before insert or update of nome on public.cargos
  for each row execute function public.tg_caixa_alta_nome();

drop trigger if exists trg_caixa_alta_funcoes on public.funcoes;
create trigger trg_caixa_alta_funcoes
  before insert or update of nome on public.funcoes
  for each row execute function public.tg_caixa_alta_nome();

drop trigger if exists trg_caixa_alta_profissionais on public.profissionais;
create trigger trg_caixa_alta_profissionais
  before insert or update of nome_completo, nome_social on public.profissionais
  for each row execute function public.tg_caixa_alta_profissional();

-- DOWN:
-- drop trigger if exists trg_caixa_alta_unidades on public.unidades;
-- drop trigger if exists trg_caixa_alta_setores on public.setores;
-- drop trigger if exists trg_caixa_alta_cargos on public.cargos;
-- drop trigger if exists trg_caixa_alta_funcoes on public.funcoes;
-- drop trigger if exists trg_caixa_alta_profissionais on public.profissionais;
-- drop function if exists public.tg_caixa_alta_nome();
-- drop function if exists public.tg_caixa_alta_profissional();
