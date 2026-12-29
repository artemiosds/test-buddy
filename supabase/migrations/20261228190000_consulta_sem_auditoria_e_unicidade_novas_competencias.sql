-- Decisões Artemio 28/12/2026. Sem DELETE, sem alterar registros antigos.
-- 1) CONSULTA sem auditoria.visualizar (MASTER/GESTOR mantêm).
update public.perfil_permissoes set concedida = false, updated_at = now()
where perfil_id = (select id from public.perfis where codigo = 'CONSULTA')
  and permissao_id = (select id from public.permissoes where codigo = 'auditoria.visualizar')
  and concedida = true;

-- 2) Competências novas (>= 01/2027): um profissional, uma linha ativa por
-- competência+unidade+tipo de folha (geral ou setor). Competências passadas
-- e a atual (12/2026) não são tocadas; profissional sem setor é normal.
create or replace function public.tg_bloquear_linha_duplicada_novas_competencias()
returns trigger language plpgsql set search_path = public as $$
declare v_ano int; v_mes int; v_cu uuid; v_tipo text;
begin
  if new.deleted_at is not null then return new; end if;
  select c.ano, c.mes, f.competencia_unidade_id, f.tipo
    into v_ano, v_mes, v_cu, v_tipo
  from public.frequencias f
  join public.competencia_unidades cu on cu.id = f.competencia_unidade_id
  join public.competencias c on c.id = cu.competencia_id
  where f.id = new.frequencia_id;
  if v_ano is null or (v_ano * 100 + v_mes) < 202701 then return new; end if;
  if exists (
    select 1 from public.frequencia_profissional fp
    join public.frequencias f2 on f2.id = fp.frequencia_id
    where fp.profissional_id = new.profissional_id
      and fp.id <> new.id and fp.deleted_at is null
      and f2.competencia_unidade_id = v_cu and f2.tipo = v_tipo
      and f2.deleted_at is null
  ) then
    raise exception 'Profissional já possui linha ativa nesta competência/unidade. Recarregue a folha — nenhuma linha foi duplicada.'
      using errcode = '23505';
  end if;
  return new;
end $$;

drop trigger if exists tg_bloquear_linha_duplicada_novas_competencias on public.frequencia_profissional;
create trigger tg_bloquear_linha_duplicada_novas_competencias
before insert or update of frequencia_id, profissional_id, deleted_at
on public.frequencia_profissional
for each row execute function public.tg_bloquear_linha_duplicada_novas_competencias();
