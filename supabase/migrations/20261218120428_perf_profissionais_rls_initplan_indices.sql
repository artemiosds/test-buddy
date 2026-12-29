-- Otimização RLS/índices em profissionais.
-- As regras de autorização permanecem equivalentes; auth.uid() passa a ser
-- avaliado por instrução e is_master(), que não depende da linha, é cacheado
-- pelo InitPlan do PostgreSQL.

DROP POLICY IF EXISTS profissionais_select_policy ON public.profissionais;
CREATE POLICY profissionais_select_policy ON public.profissionais
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_master((SELECT auth.uid())))
    OR public.has_permission((SELECT auth.uid()), 'profissional.visualizar'::text, unidade_id, secretaria_id)
  );

DROP POLICY IF EXISTS profissionais_insert_policy ON public.profissionais;
CREATE POLICY profissionais_insert_policy ON public.profissionais
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_master((SELECT auth.uid())))
    OR public.has_permission((SELECT auth.uid()), 'profissional.criar'::text, unidade_id, secretaria_id)
  );

DROP POLICY IF EXISTS profissionais_update_policy ON public.profissionais;
CREATE POLICY profissionais_update_policy ON public.profissionais
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_master((SELECT auth.uid())))
    OR public.has_permission((SELECT auth.uid()), 'profissional.editar'::text, unidade_id, secretaria_id)
    OR (
      unidade_id IS NOT NULL
      AND (SELECT EXISTS (
        SELECT 1
        FROM public.usuarios AS u
        WHERE u.id = (SELECT auth.uid())
      ))
    )
  )
  WITH CHECK (
    (SELECT public.is_master((SELECT auth.uid())))
    OR public.has_permission((SELECT auth.uid()), 'profissional.editar'::text, unidade_id, secretaria_id)
    OR (
      unidade_id IS NOT NULL
      AND (SELECT EXISTS (
        SELECT 1
        FROM public.usuarios AS u
        WHERE u.id = (SELECT auth.uid())
      ))
    )
  );

DROP POLICY IF EXISTS profissionais_delete_policy ON public.profissionais;
CREATE POLICY profissionais_delete_policy ON public.profissionais
  FOR DELETE TO authenticated
  USING (
    (SELECT public.is_master((SELECT auth.uid())))
    OR public.has_permission((SELECT auth.uid()), 'profissional.excluir'::text, unidade_id, secretaria_id)
  );

-- pol_vinculos_write_v2 é uma política permissiva mais abrangente:
-- is_master(auth.uid()) OR has_permission(...).
-- A política pol_vinculos_write só admite has_permission(...); por isso é
-- logicamente redundante quando ambas são combinadas por OR. Mantemos v2,
-- preservando exatamente o conjunto efetivo de operações autorizadas.
DROP POLICY IF EXISTS pol_vinculos_write ON public.vinculos;

-- cargo_id e funcao_id não tinham índices no banco auditado.
-- setor_id e vinculo_id já possuem índices btree utilizados; não criamos
-- duplicatas (os índices existentes atendem esses filtros/joins).
CREATE INDEX IF NOT EXISTS idx_profissionais_cargo_id
  ON public.profissionais USING btree (cargo_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profissionais_funcao_id
  ON public.profissionais USING btree (funcao_id)
  WHERE deleted_at IS NULL;
