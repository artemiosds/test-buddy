-- Baixa de pendencias institucionais sem objeto + baixa automatica na aprovacao
-- Autorizado por Artemio em 28/12/2026. Nenhum DELETE: status resolvida + historico.
-- Mantem abertas: folhas rejeitadas/devolvidas (reais) e rascunho jul/2026 sem aprovada correspondente.

create or replace function public.tg_baixar_pendencias_folha_aprovada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if new.status = 'aprovada' and old.status is distinct from 'aprovada' then
    for v_id in
      update public.pendencias p
         set status = 'resolvida',
             resolvida_em = now(),
             updated_at = now()
       where p.status = 'aberta'
         and (
           p.frequencia_id = new.id
           or exists (
             select 1 from public.frequencias f
              where f.id = p.frequencia_id
                and f.status = 'rascunho'
                and f.competencia_unidade_id = new.competencia_unidade_id
           )
         )
      returning p.id
    loop
      insert into public.pendencia_historico (pendencia_id, acao, status_anterior, status_novo, comentario, autor_id, metadata)
      values (v_id, 'resolver', 'aberta', 'resolvida',
              'Baixa automatica: folha de frequencia aprovada, pendencia sem objeto.',
              new.aprovada_por,
              jsonb_build_object('origem', 'baixa_automatica_aprovacao', 'frequencia_id', new.id));
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_baixar_pendencias_folha_aprovada on public.frequencias;
create trigger trg_baixar_pendencias_folha_aprovada
  after update of status on public.frequencias
  for each row
  execute function public.tg_baixar_pendencias_folha_aprovada();

-- Baixa em lote das pendencias ja sem objeto (folha aprovada, ou rascunho
-- duplicado com outra folha aprovada na mesma competencia/unidade).
do $$
declare
  v_id uuid;
  v_motivo text;
begin
  for v_id, v_motivo in
    update public.pendencias p
       set status = 'resolvida',
           resolvida_em = now(),
           updated_at = now()
      from public.frequencias f
     where p.frequencia_id = f.id
       and p.status = 'aberta'
       and (
         f.status = 'aprovada'
         or (
           f.status = 'rascunho'
           and exists (
             select 1 from public.frequencias f2
              where f2.status = 'aprovada'
                and f2.id <> f.id
                and f2.competencia_unidade_id = f.competencia_unidade_id
           )
         )
       )
    returning p.id,
      case when f.status = 'aprovada'
           then 'folha aprovada'
           else 'rascunho duplicado com folha aprovada na mesma competencia/unidade'
      end
  loop
    insert into public.pendencia_historico (pendencia_id, acao, status_anterior, status_novo, comentario, metadata)
    values (v_id, 'resolver', 'aberta', 'resolvida',
            'Baixa em lote autorizada por Artemio em 28/12/2026: ' || v_motivo || '; pendencia sem objeto. Historico preservado, nenhum registro apagado.',
            jsonb_build_object('origem', 'baixa_lote_20261228', 'motivo', v_motivo));
  end loop;
end;
$$;
