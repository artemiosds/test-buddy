-- Correções 28/12/2026 — sem DELETE de dados, só regra de acesso. Reversão no relatório.
BEGIN;
-- Fase 7: escopo unidade/secretaria em has_permission_core
CREATE OR REPLACE FUNCTION public.has_permission_core(_user_id uuid, _codigo text, _unidade_id uuid DEFAULT NULL, _secretaria_id uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _perm_id UUID; _perfil_id UUID; _revogada BOOLEAN; _concedida_individual BOOLEAN; _usuario_ativo BOOLEAN; _concedida_perfil BOOLEAN; _todas_unidades BOOLEAN; _todas_secretarias BOOLEAN; _secretaria_cadastro UUID;
BEGIN
  SELECT (deleted_at IS NULL AND status='ativo'), perfil_id, acesso_todas_unidades, acesso_todas_secretarias, secretaria_id
    INTO _usuario_ativo,_perfil_id,_todas_unidades,_todas_secretarias,_secretaria_cadastro
  FROM public.usuarios WHERE id=_user_id;
  IF _usuario_ativo IS NOT TRUE THEN RETURN false; END IF;
  IF public.is_master_db(_user_id) THEN RETURN true; END IF;
  SELECT id INTO _perm_id FROM public.permissoes WHERE codigo=_codigo AND ativa=true AND deleted_at IS NULL;
  IF _perm_id IS NULL THEN RETURN false; END IF;
  -- Escopo: unidade informada exige vínculo (ou acesso global, ou concessão individual na unidade)
  IF _unidade_id IS NOT NULL AND NOT coalesce(_todas_unidades,false) THEN
    IF NOT EXISTS (SELECT 1 FROM public.usuario_unidades uu WHERE uu.usuario_id=_user_id AND uu.unidade_id=_unidade_id AND uu.deleted_at IS NULL AND (uu.data_fim IS NULL OR uu.data_fim>=current_date))
       AND NOT EXISTS (SELECT 1 FROM public.usuario_permissoes up WHERE up.usuario_id=_user_id AND up.permissao_id=_perm_id AND up.tipo='concedida' AND up.deleted_at IS NULL AND up.unidade_id=_unidade_id)
       AND NOT EXISTS (SELECT 1 FROM public.perfil_permissoes_unidade ppu WHERE ppu.perfil_id=_perfil_id AND ppu.permissao_id=_perm_id AND ppu.unidade_id=_unidade_id AND ppu.concedida=true)
    THEN RETURN false; END IF;
  END IF;
  IF _secretaria_id IS NOT NULL AND NOT coalesce(_todas_secretarias,false) THEN
    IF _secretaria_cadastro IS DISTINCT FROM _secretaria_id
       AND NOT EXISTS (SELECT 1 FROM public.usuario_secretarias us WHERE us.usuario_id=_user_id AND us.secretaria_id=_secretaria_id AND us.deleted_at IS NULL AND (us.data_fim IS NULL OR us.data_fim>=current_date))
    THEN RETURN false; END IF;
  END IF;
  SELECT EXISTS (SELECT 1 FROM public.usuario_permissoes WHERE usuario_id=_user_id AND permissao_id=_perm_id AND tipo='revogada' AND deleted_at IS NULL AND valido_de<=now() AND (valido_ate IS NULL OR valido_ate>now()) AND (unidade_id IS NULL OR unidade_id=_unidade_id) AND (secretaria_id IS NULL OR secretaria_id=_secretaria_id)) INTO _revogada;
  IF _revogada THEN RETURN false; END IF;
  SELECT EXISTS (SELECT 1 FROM public.usuario_permissoes WHERE usuario_id=_user_id AND permissao_id=_perm_id AND tipo='concedida' AND deleted_at IS NULL AND valido_de<=now() AND (valido_ate IS NULL OR valido_ate>now()) AND (unidade_id IS NULL OR unidade_id=_unidade_id) AND (secretaria_id IS NULL OR secretaria_id=_secretaria_id)) INTO _concedida_individual;
  IF _concedida_individual THEN RETURN true; END IF;
  IF _perfil_id IS NOT NULL THEN
    IF _unidade_id IS NOT NULL THEN
      SELECT concedida INTO _concedida_perfil FROM public.perfil_permissoes_unidade WHERE perfil_id=_perfil_id AND permissao_id=_perm_id AND unidade_id=_unidade_id;
      IF _concedida_perfil IS NOT NULL THEN RETURN _concedida_perfil; END IF;
    END IF;
    SELECT EXISTS (SELECT 1 FROM public.perfil_permissoes WHERE perfil_id=_perfil_id AND permissao_id=_perm_id AND concedida=true) INTO _concedida_perfil;
    IF _concedida_perfil THEN RETURN true; END IF;
  END IF;
  RETURN false;
END $function$;

-- Fase 4: Piso só com permissão específica
DROP POLICY IF EXISTS piso_enfermagem_select ON public.piso_enfermagem;
CREATE POLICY piso_enfermagem_select ON public.piso_enfermagem FOR SELECT USING (
  is_master(auth.uid()) OR EXISTS (SELECT 1 FROM profissionais p WHERE p.cpf::text=piso_enfermagem.cpf AND (has_permission(auth.uid(),'piso.visualizar',p.unidade_id,p.secretaria_id) OR has_permission(auth.uid(),'profissional.dados_salariais',p.unidade_id,p.secretaria_id)))
  OR has_permission(auth.uid(),'piso.visualizar') OR has_permission(auth.uid(),'profissional.dados_salariais'));
DROP POLICY IF EXISTS piso_enfermagem_all ON public.piso_enfermagem;
DROP POLICY IF EXISTS piso_enfermagem_write ON public.piso_enfermagem;
CREATE POLICY piso_enfermagem_write ON public.piso_enfermagem FOR ALL USING (is_master(auth.uid()) OR has_permission(auth.uid(),'piso.importar')) WITH CHECK (is_master(auth.uid()) OR has_permission(auth.uid(),'piso.importar'));

-- Fase 5: documentos_insert sem OR true
DROP POLICY IF EXISTS documentos_insert ON public.documentos;
CREATE POLICY documentos_insert ON public.documentos FOR INSERT WITH CHECK (is_master(auth.uid()) OR created_by=auth.uid() OR has_permission(auth.uid(),'documento.upload',unidade_id,secretaria_id));

-- Fase 3: UPDATE profissionais sem cláusula qualquer-usuário; DELETE linha só excluir/master; auditoria linhas
DROP POLICY IF EXISTS profissionais_update_policy ON public.profissionais;
CREATE POLICY profissionais_update_policy ON public.profissionais FOR UPDATE USING (is_master(auth.uid()) OR has_permission(auth.uid(),'profissional.editar',unidade_id,secretaria_id)) WITH CHECK (is_master(auth.uid()) OR has_permission(auth.uid(),'profissional.editar',unidade_id,secretaria_id));
DROP POLICY IF EXISTS frequencia_profissional_delete ON public.frequencia_profissional;
CREATE POLICY frequencia_profissional_delete ON public.frequencia_profissional FOR DELETE USING (is_master(auth.uid()) OR EXISTS (SELECT 1 FROM frequencias f JOIN competencia_unidades cu ON cu.id=f.competencia_unidade_id WHERE f.id=frequencia_profissional.frequencia_id AND has_permission(auth.uid(),'frequencia.excluir',cu.unidade_id,NULL)));
DROP TRIGGER IF EXISTS trg_freq_prof_audit ON public.frequencia_profissional;
CREATE TRIGGER trg_freq_prof_audit AFTER INSERT OR DELETE OR UPDATE ON public.frequencia_profissional FOR EACH ROW EXECUTE FUNCTION tg_audit_row();

-- Fase 8: pendências por perfil+unidade (sem leitura ampla)
DROP POLICY IF EXISTS pendencias_select ON public.pendencias;
CREATE POLICY pendencias_select ON public.pendencias FOR SELECT USING (is_master(auth.uid()) OR responsavel_id=auth.uid() OR created_by=auth.uid() OR has_permission(auth.uid(),'pendencia.visualizar',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.gerenciar',unidade_id,secretaria_id));
DROP POLICY IF EXISTS pendencias_insert ON public.pendencias;
CREATE POLICY pendencias_insert ON public.pendencias FOR INSERT WITH CHECK (is_master(auth.uid()) OR has_permission(auth.uid(),'pendencia.criar',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.gerenciar',unidade_id,secretaria_id));
DROP POLICY IF EXISTS pendencias_update ON public.pendencias;
CREATE POLICY pendencias_update ON public.pendencias FOR UPDATE USING (is_master(auth.uid()) OR responsavel_id=auth.uid() OR has_permission(auth.uid(),'pendencia.editar',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.gerenciar',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.responder',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.resolver',unidade_id,secretaria_id)) WITH CHECK (is_master(auth.uid()) OR responsavel_id=auth.uid() OR has_permission(auth.uid(),'pendencia.editar',unidade_id,secretaria_id) OR has_permission(auth.uid(),'pendencia.gerenciar',unidade_id,secretaria_id));
DROP POLICY IF EXISTS pendencia_historico_select ON public.pendencia_historico;
CREATE POLICY pendencia_historico_select ON public.pendencia_historico FOR SELECT USING (is_master(auth.uid()) OR autor_id=auth.uid() OR EXISTS (SELECT 1 FROM pendencias pe WHERE pe.id=pendencia_historico.pendencia_id AND (pe.responsavel_id=auth.uid() OR pe.created_by=auth.uid() OR has_permission(auth.uid(),'pendencia.visualizar',pe.unidade_id,pe.secretaria_id))));
DROP POLICY IF EXISTS pendencia_historico_insert ON public.pendencia_historico;
CREATE POLICY pendencia_historico_insert ON public.pendencia_historico FOR INSERT WITH CHECK (is_master(auth.uid()) OR autor_id=auth.uid() OR EXISTS (SELECT 1 FROM pendencias pe WHERE pe.id=pendencia_historico.pendencia_id AND has_permission(auth.uid(),'pendencia.gerenciar',pe.unidade_id,pe.secretaria_id)));
COMMIT;
