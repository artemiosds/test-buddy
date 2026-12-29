CREATE OR REPLACE FUNCTION public.has_permission_core(
  _user_id uuid,
  _codigo text,
  _unidade_id uuid DEFAULT NULL::uuid,
  _secretaria_id uuid DEFAULT NULL::uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _perm_id UUID;
  _perfil_id UUID;
  _revogada BOOLEAN;
  _concedida_individual BOOLEAN;
  _usuario_ativo BOOLEAN;
  _concedida_perfil BOOLEAN;
BEGIN
  -- Validação de conta ANTES de qualquer privilégio (bloqueado/inativo/removido = sem acesso)
  SELECT (deleted_at IS NULL AND status = 'ativo'), perfil_id
    INTO _usuario_ativo, _perfil_id
  FROM public.usuarios WHERE id = _user_id;

  IF _usuario_ativo IS NOT TRUE THEN
    RETURN false;
  END IF;

  IF public.is_master_db(_user_id) THEN
    RETURN true;
  END IF;

  SELECT id INTO _perm_id
  FROM public.permissoes
  WHERE codigo = _codigo AND ativa = true AND deleted_at IS NULL;

  IF _perm_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.usuario_permissoes
    WHERE usuario_id = _user_id AND permissao_id = _perm_id
      AND tipo = 'revogada' AND deleted_at IS NULL
      AND valido_de <= now() AND (valido_ate IS NULL OR valido_ate > now())
      AND (unidade_id IS NULL OR unidade_id = _unidade_id)
      AND (secretaria_id IS NULL OR secretaria_id = _secretaria_id)
  ) INTO _revogada;

  IF _revogada THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.usuario_permissoes
    WHERE usuario_id = _user_id AND permissao_id = _perm_id
      AND tipo = 'concedida' AND deleted_at IS NULL
      AND valido_de <= now() AND (valido_ate IS NULL OR valido_ate > now())
      AND (unidade_id IS NULL OR unidade_id = _unidade_id)
      AND (secretaria_id IS NULL OR secretaria_id = _secretaria_id)
  ) INTO _concedida_individual;

  IF _concedida_individual THEN
    RETURN true;
  END IF;

  IF _perfil_id IS NOT NULL THEN
    IF _unidade_id IS NOT NULL THEN
      SELECT concedida INTO _concedida_perfil
        FROM public.perfil_permissoes_unidade
       WHERE perfil_id = _perfil_id
         AND permissao_id = _perm_id
         AND unidade_id = _unidade_id;

      IF _concedida_perfil IS NOT NULL THEN
        RETURN _concedida_perfil;
      END IF;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.perfil_permissoes
      WHERE perfil_id = _perfil_id
        AND permissao_id = _perm_id
        AND concedida = true
    ) INTO _concedida_perfil;

    IF _concedida_perfil THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END $function$;
