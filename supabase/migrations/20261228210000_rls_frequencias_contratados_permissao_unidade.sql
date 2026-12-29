-- RLS de frequencias_contratados igual a frequencia_profissional (efetivos):
-- escrita/exclusao so com permissao de frequencia na unidade da linha.
-- Auditoria 28/12/2026 (Auditoria_Salvamento_Folhas): a policy antiga era so
-- por unidade (get_minhas_unidades_ids), sem permissao e sem checar vinculo
-- vencido/inativo -- CONSULTA vinculada inseria/alterava/excluia fisicamente
-- linha de contratado via API.
--
-- Modelo aplicado (mesmo dos efetivos, com unidade_id direto na linha):
--   SELECT  frequencia.visualizar na unidade
--   INSERT  frequencia.editar     na unidade
--   UPDATE  frequencia.editar     na unidade (using + with check)
--   DELETE  frequencia.excluir    na unidade (fisico fechado sem permissao)
-- has_permission ja exige usuario ativo, vinculo vigente na unidade
-- (data_fim), respeita revogacao/concessao individual e override por unidade.
-- Matriz conferida em 28/12/2026: DIRETOR_UNIDADE, ADMINISTRATIVO, GESTOR e
-- MASTER tem visualizar+editar (quem preenche nao tranca); CONSULTA so
-- visualizar/exportar; excluir so GESTOR/MASTER (+ concessao individual).
-- Nenhum dado e alterado/apagado. Funcoes SECURITY DEFINER (Motor/RPCs) nao
-- sao afetadas por RLS. Grants excessivos revogados (defesa em profundidade):
-- anon perde tudo (policies ja eram so authenticated; anon ja via 0 linhas);
-- authenticated mantem SELECT/INSERT/UPDATE/DELETE sob RLS e perde
-- TRUNCATE/TRIGGER/REFERENCES.
--
-- DOWN (reversao manual, se necessario): recriar as 4 policies com
--   (is_master(auth.uid()) OR unidade_id IN (SELECT get_minhas_unidades_ids()))
-- e re-conceder os grants revogados abaixo.

alter table public.frequencias_contratados enable row level security;

drop policy if exists frequencias_contratados_select on public.frequencias_contratados;
drop policy if exists frequencias_contratados_insert on public.frequencias_contratados;
drop policy if exists frequencias_contratados_update on public.frequencias_contratados;
drop policy if exists frequencias_contratados_delete on public.frequencias_contratados;

create policy frequencias_contratados_select
  on public.frequencias_contratados
  for select
  to authenticated
  using (
    is_master(auth.uid())
    or has_permission(auth.uid(), 'frequencia.visualizar', unidade_id, null::uuid)
  );

create policy frequencias_contratados_insert
  on public.frequencias_contratados
  for insert
  to authenticated
  with check (
    is_master(auth.uid())
    or has_permission(auth.uid(), 'frequencia.editar', unidade_id, null::uuid)
  );

create policy frequencias_contratados_update
  on public.frequencias_contratados
  for update
  to authenticated
  using (
    is_master(auth.uid())
    or has_permission(auth.uid(), 'frequencia.editar', unidade_id, null::uuid)
  )
  with check (
    is_master(auth.uid())
    or has_permission(auth.uid(), 'frequencia.editar', unidade_id, null::uuid)
  );

create policy frequencias_contratados_delete
  on public.frequencias_contratados
  for delete
  to authenticated
  using (
    is_master(auth.uid())
    or has_permission(auth.uid(), 'frequencia.excluir', unidade_id, null::uuid)
  );

revoke all on table public.frequencias_contratados from anon;
revoke truncate, trigger, references on table public.frequencias_contratados from authenticated;
grant select, insert, update, delete on table public.frequencias_contratados to authenticated;
