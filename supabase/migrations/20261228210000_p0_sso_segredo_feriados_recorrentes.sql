-- P0 28/12/2026 (varredura das outras páginas, frentes 5 e 7)
--
-- 1) Sistemas externos: o segredo SSO (private_key) e o nonce deixam de ser
--    legíveis pelo navegador. Antes: policy SELECT para qualquer autenticado
--    (ativo = true) + select("*") na grade entregavam a chave privada a
--    qualquer usuário logado. Agora só o servidor (service_role) lê o segredo;
--    o cliente recebe apenas colunas não secretas.
-- 2) Feriados recorrentes: função idempotente de materialização por ano +
--    cron mensal (ano corrente e seguinte) + geração imediata de 2027.
--    Sem DELETE, sem apagar existentes; duplicidade barrada pelo índice
--    único (data, descricao, abrangencia) já existente.
--
-- Reversível: grants podem ser restaurados; função/cron podem ser removidos;
-- feriados gerados são linhas comuns do calendário (removíveis pela tela,
-- com soft-delete).

-- ---------------------------------------------------------------------------
-- 1) Segredo SSO fora do alcance do cliente
-- ---------------------------------------------------------------------------
revoke select, insert, update, delete on public.sistemas_externos from anon;
revoke select, insert, update, delete on public.sistemas_externos from authenticated;

grant select (
  id, nome, descricao, url_base, icone, cor, ordem, status,
  tipo_autenticacao, endpoint_sso, endpoint_logout, endpoint_refresh,
  audience, issuer, token_exp_segundos, ativo, created_at, updated_at,
  clock_skew_segundos, jti_enabled, expiracao, clock_skew, public_key
) on public.sistemas_externos to authenticated;
-- private_key e nonce: nenhuma concessão a anon/authenticated.

-- ---------------------------------------------------------------------------
-- 2) Feriados recorrentes
-- ---------------------------------------------------------------------------
create or replace function public.materializar_feriados_recorrentes(p_ano integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inseridos integer;
begin
  if p_ano is null or p_ano < 2000 or p_ano > 2100 then
    raise exception 'Ano inválido para materializar feriados: %', p_ano;
  end if;

  -- Chamada pelo cron/servidor (sem usuário) ou por quem pode editar
  -- configuração (mesma permissão da policy de escrita do calendário).
  if auth.uid() is not null
     and not public.has_permission(auth.uid(), 'configuracao.editar') then
    raise exception 'Sem permissão para gerar feriados recorrentes.';
  end if;

  with base as (
    -- Recorrente mais recente de cada data/descrição/abrangência.
    select distinct on (
             extract(month from data), extract(day from data), descricao, abrangencia
           )
           data, descricao, tipo, abrangencia, ato_normativo, observacoes
      from public.calendario_institucional
     where eh_recorrente
       and deleted_at is null
       and extract(year from data) < p_ano
     order by extract(month from data), extract(day from data),
              descricao, abrangencia, data desc
  ),
  novos as (
    select make_date(
             p_ano,
             extract(month from data)::integer,
             extract(day from data)::integer
           ) as data,
           descricao, tipo, abrangencia, ato_normativo, observacoes
      from base
     -- 29/02 só existe em ano bissexto; nos demais, não inventa data.
     where not (
       extract(month from data) = 2
       and extract(day from data) = 29
       and not (
         (p_ano % 4 = 0 and p_ano % 100 <> 0) or p_ano % 400 = 0
       )
     )
  )
  insert into public.calendario_institucional
    (data, descricao, tipo, abrangencia, ato_normativo, observacoes, eh_recorrente)
  select data, descricao, tipo, abrangencia, ato_normativo, observacoes, true
    from novos
  on conflict (data, descricao, abrangencia) do nothing;

  get diagnostics v_inseridos = row_count;
  return v_inseridos;
end;
$$;

revoke all on function public.materializar_feriados_recorrentes(integer) from public;
revoke all on function public.materializar_feriados_recorrentes(integer) from anon;
grant execute on function public.materializar_feriados_recorrentes(integer) to authenticated;

comment on function public.materializar_feriados_recorrentes(integer) is
  'P0 28/12/2026: copia feriados recorrentes de anos anteriores para p_ano, sem duplicar (on conflict do nothing) e sem apagar existentes. Retorna quantos foram inseridos.';

-- Verificação mensal: garante ano corrente e seguinte materializados.
select cron.unschedule(jobid)
  from cron.job
 where jobname = 'feriados-recorrentes-mensal';

select cron.schedule(
  'feriados-recorrentes-mensal',
  '0 6 1 * *',
  $cron$
    select public.materializar_feriados_recorrentes(extract(year from now())::integer);
    select public.materializar_feriados_recorrentes(extract(year from now())::integer + 1);
  $cron$
);

-- Geração imediata do ano seguinte ao da correção.
select public.materializar_feriados_recorrentes(2027);
