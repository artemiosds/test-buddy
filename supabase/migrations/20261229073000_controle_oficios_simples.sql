-- Controle de Ofícios simples (decisão do Artemio, 29/12/2026).
-- Nada de assinatura nem complexidade: só numerar, registrar e acompanhar.
--
-- Dois tipos:
--   (a) 'secretaria' — sequência geral única da secretaria inteira,
--       sincronizada com todas as unidades: qualquer unidade/perfil
--       autorizado emite e recebe o próximo número dessa sequência.
--   (b) 'unidade' — cada unidade tem a sua sequência interna, separada.
--
-- Regras: número só na emissão (rascunho não consome), sequência anual
-- automática (virada de ano volta a 001), cancelado nunca é reutilizado,
-- assunto e destinatário obrigatórios, todos os perfis autorizados veem
-- os números usados da secretaria; os da unidade, quem tem escopo nela.
--
-- Segurança: RLS forçada, leitura por policy, escrita SOMENTE por RPC
-- transacional (SECURITY DEFINER) com trava consultiva por sequência —
-- duas emissões simultâneas nunca colidem nem repetem número.
-- Permissões oficio.* por perfil + escopo de unidade no banco.
-- Migration aditiva e reversível: cria tabelas/funções/permissões novas,
-- não altera nem apaga dado existente. DOWN comentado no fim do arquivo.

-- ---------------------------------------------------------------- tabelas
create table if not exists public.oficios (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('secretaria', 'unidade')),
  secretaria_id uuid references public.secretarias (id),
  -- tipo 'unidade': unidade emissora (obrigatória).
  -- tipo 'secretaria': unidade de origem de quem emitiu (pode ser nula
  -- para MASTER/GESTOR amplo emitindo direto pela secretaria).
  unidade_id uuid references public.unidades (id),
  ano integer,
  numero integer,
  assunto text not null check (length(trim(assunto)) >= 3),
  destinatario text not null check (length(trim(destinatario)) >= 2),
  observacao text,
  situacao text not null default 'rascunho'
    check (situacao in ('rascunho', 'emitido', 'cancelado')),
  -- Acompanhamento simples do ofício emitido.
  acompanhamento text
    check (acompanhamento in ('aguardando_resposta', 'respondido', 'arquivado')),
  prazo_resposta date,
  respondido_em timestamptz,
  idempotency_key uuid unique,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  emitido_em timestamptz,
  emitido_por uuid,
  cancelado_em timestamptz,
  cancelado_por uuid,
  motivo_cancelamento text,
  deleted_at timestamptz,
  check (tipo <> 'unidade' or unidade_id is not null),
  -- Número só existe depois da emissão; rascunho nunca consome sequência.
  check (
    (situacao = 'rascunho' and numero is null and ano is null)
    or (situacao in ('emitido', 'cancelado') and numero is not null and ano is not null)
  ),
  check (numero is null or numero > 0)
);

-- Um número nunca se repete dentro da sua sequência (cancelado inclusive).
create unique index if not exists oficios_secretaria_numero_unico
  on public.oficios (secretaria_id, ano, numero)
  where tipo = 'secretaria' and numero is not null;
create unique index if not exists oficios_unidade_numero_unico
  on public.oficios (unidade_id, ano, numero)
  where tipo = 'unidade' and numero is not null;
create index if not exists oficios_busca_idx
  on public.oficios (tipo, ano desc, numero desc)
  where deleted_at is null;
create index if not exists oficios_unidade_idx
  on public.oficios (unidade_id, situacao)
  where deleted_at is null;

-- Contador por sequência/ano. A virada de ano é automática: ano novo é
-- linha nova, começando do zero (primeira emissão = 001).
create table if not exists public.oficio_sequencias (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('secretaria', 'unidade')),
  secretaria_id uuid references public.secretarias (id),
  unidade_id uuid references public.unidades (id),
  ano integer not null,
  ultimo integer not null default 0 check (ultimo >= 0),
  updated_at timestamptz not null default now(),
  check (
    (tipo = 'secretaria' and secretaria_id is not null and unidade_id is null)
    or (tipo = 'unidade' and unidade_id is not null)
  )
);
create unique index if not exists oficio_sequencias_secretaria_unica
  on public.oficio_sequencias (secretaria_id, ano) where tipo = 'secretaria';
create unique index if not exists oficio_sequencias_unidade_unica
  on public.oficio_sequencias (unidade_id, ano) where tipo = 'unidade';

-- Trilha imutável de movimentações (criado, emitido, cancelado etc.).
create table if not exists public.oficio_movimentacoes (
  id uuid primary key default gen_random_uuid(),
  oficio_id uuid not null references public.oficios (id),
  acao text not null,
  detalhe jsonb,
  autor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists oficio_movimentacoes_oficio_idx
  on public.oficio_movimentacoes (oficio_id, created_at);

-- ------------------------------------------------------- escopo/permissão
-- Mesma regra institucional do escopo de unidades (28/12/2026):
-- MASTER/acesso_todas_unidades = amplo; vínculo restringe qualquer
-- perfil (inclusive GESTOR); GESTOR sem vínculo = amplo; demais perfis
-- sem vínculo = nenhuma unidade.
create or replace function public.oficio_no_escopo(_user_id uuid, _unidade_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _perfil text;
  _todas boolean;
  _vinculos integer;
begin
  if _user_id is null or _unidade_id is null then
    return false;
  end if;
  if public.is_master(_user_id) then
    return true;
  end if;
  select p.codigo, u.acesso_todas_unidades
    into _perfil, _todas
  from public.usuarios u
  left join public.perfis p on p.id = u.perfil_id
  where u.id = _user_id and u.deleted_at is null and u.status = 'ativo';
  if not found then
    return false;
  end if;
  if coalesce(_todas, false) then
    return true;
  end if;
  select count(*) into _vinculos
  from public.usuario_unidades uu
  where uu.usuario_id = _user_id and uu.deleted_at is null
    and (uu.data_fim is null or uu.data_fim >= current_date);
  if _vinculos = 0 then
    return _perfil in ('GESTOR', 'ADMIN_SMS');
  end if;
  return exists (
    select 1 from public.usuario_unidades uu
    where uu.usuario_id = _user_id and uu.unidade_id = _unidade_id
      and uu.deleted_at is null
      and (uu.data_fim is null or uu.data_fim >= current_date)
  );
end;
$$;

-- Permissão oficio.* com escopo: código concedido (perfil ou individual,
-- respeitando revogação e concessão por unidade) E unidade no escopo.
-- _unidade_id nulo = permissão geral (sequência da secretaria).
create or replace function public.oficio_pode(_user_id uuid, _codigo text, _unidade_id uuid default null)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _perm_id uuid;
  _perfil_id uuid;
  _concedida boolean;
begin
  if _user_id is null then
    return false;
  end if;
  if public.is_master(_user_id) then
    return true;
  end if;
  select u.perfil_id into _perfil_id
  from public.usuarios u
  where u.id = _user_id and u.deleted_at is null and u.status = 'ativo';
  if not found then
    return false;
  end if;
  select id into _perm_id
  from public.permissoes
  where codigo = _codigo and ativa = true and deleted_at is null;
  if _perm_id is null then
    return false;
  end if;
  -- Revogação individual (geral ou nesta unidade) sempre vence.
  if exists (
    select 1 from public.usuario_permissoes up
    where up.usuario_id = _user_id and up.permissao_id = _perm_id
      and up.tipo = 'revogada' and up.deleted_at is null
      and up.valido_de <= now() and (up.valido_ate is null or up.valido_ate > now())
      and (up.unidade_id is null or up.unidade_id = _unidade_id)
  ) then
    return false;
  end if;
  -- Concessão individual válida (geral ou nesta unidade).
  _concedida := exists (
    select 1 from public.usuario_permissoes up
    where up.usuario_id = _user_id and up.permissao_id = _perm_id
      and up.tipo = 'concedida' and up.deleted_at is null
      and up.valido_de <= now() and (up.valido_ate is null or up.valido_ate > now())
      and (up.unidade_id is null or up.unidade_id = _unidade_id)
  );
  if not coalesce(_concedida, false) and _perfil_id is not null then
    _concedida := null;
    if _unidade_id is not null then
      select ppu.concedida into _concedida
      from public.perfil_permissoes_unidade ppu
      where ppu.perfil_id = _perfil_id and ppu.permissao_id = _perm_id
        and ppu.unidade_id = _unidade_id;
    end if;
    if _concedida is null then
      _concedida := exists (
        select 1 from public.perfil_permissoes pp
        where pp.perfil_id = _perfil_id and pp.permissao_id = _perm_id
          and pp.concedida = true
      );
    end if;
  end if;
  if not coalesce(_concedida, false) then
    return false;
  end if;
  if _unidade_id is null then
    return true;
  end if;
  return public.oficio_no_escopo(_user_id, _unidade_id)
    or exists (
      select 1 from public.usuario_permissoes up
      where up.usuario_id = _user_id and up.permissao_id = _perm_id
        and up.tipo = 'concedida' and up.deleted_at is null
        and up.unidade_id = _unidade_id
    )
    or exists (
      select 1 from public.perfil_permissoes_unidade ppu
      where ppu.perfil_id = _perfil_id and ppu.permissao_id = _perm_id
        and ppu.unidade_id = _unidade_id and ppu.concedida = true
    );
end;
$$;

-- --------------------------------------------------------------- auditoria
create or replace function public.oficio_registrar(
  _oficio_id uuid, _acao text, _detalhe jsonb default null
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _email text;
begin
  insert into public.oficio_movimentacoes (oficio_id, acao, detalhe, autor_id)
  values (_oficio_id, _acao, _detalhe, auth.uid());
  select u.email::text into _email from public.usuarios u where u.id = auth.uid();
  insert into public.audit_log (usuario_id, usuario_email, operacao, tabela, registro_id, contexto)
  values (
    auth.uid(), _email, 'custom', 'oficios', _oficio_id::text,
    jsonb_build_object('acao', _acao) || coalesce(_detalhe, '{}'::jsonb)
  );
end;
$$;

create or replace function public.oficio_json(_o public.oficios)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select to_jsonb(_o) || jsonb_build_object(
    'unidade_nome', (select un.nome from public.unidades un where un.id = _o.unidade_id),
    'unidade_sigla', (select un.sigla from public.unidades un where un.id = _o.unidade_id),
    'numero_formatado',
      case when _o.numero is null then null
           else lpad(_o.numero::text, 3, '0') || '/' || _o.ano::text end
  );
$$;

-- Valida tipo/unidade/secretaria e devolve a secretaria resolvida.
create or replace function public.oficio_validar_emissor(
  _tipo text, _unidade_id uuid, _permissao text
)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _secretaria_id uuid;
  _unidade_secretaria uuid;
  _amplo boolean;
begin
  if _tipo not in ('secretaria', 'unidade') then
    raise exception 'Tipo de ofício inválido: %', _tipo;
  end if;
  if _tipo = 'unidade' then
    if _unidade_id is null then
      raise exception 'Ofício da unidade exige a unidade emissora.';
    end if;
    select un.secretaria_id into _unidade_secretaria
    from public.unidades un
    where un.id = _unidade_id and un.deleted_at is null and un.status = 'ativa';
    if not found then
      raise exception 'Unidade emissora não encontrada ou inativa.';
    end if;
    if not public.oficio_pode(auth.uid(), _permissao, _unidade_id) then
      raise exception 'Sem permissão para emitir ofício nesta unidade.';
    end if;
    return _unidade_secretaria;
  end if;
  -- Secretaria: sequência geral. Quem emite precisa da permissão e de
  -- uma unidade de origem dentro do escopo (MASTER/GESTOR amplo pode
  -- emitir direto, sem unidade de origem).
  if not public.oficio_pode(auth.uid(), _permissao, null) then
    raise exception 'Sem permissão para emitir ofício da secretaria.';
  end if;
  if _unidade_id is not null then
    select un.secretaria_id into _unidade_secretaria
    from public.unidades un
    where un.id = _unidade_id and un.deleted_at is null and un.status = 'ativa';
    if not found then
      raise exception 'Unidade de origem não encontrada ou inativa.';
    end if;
    if not public.oficio_no_escopo(auth.uid(), _unidade_id) then
      raise exception 'Unidade de origem fora do seu escopo.';
    end if;
    return _unidade_secretaria;
  end if;
  select (u.acesso_todas_unidades
          or ((select p.codigo from public.perfis p where p.id = u.perfil_id)
              in ('GESTOR', 'ADMIN_SMS')
              and not exists (select 1 from public.usuario_unidades uu
                              where uu.usuario_id = u.id and uu.deleted_at is null)))
    into _amplo
  from public.usuarios u where u.id = auth.uid();
  if not (public.is_master(auth.uid()) or coalesce(_amplo, false)) then
    raise exception 'Informe a unidade de origem do ofício da secretaria.';
  end if;
  select u.secretaria_id into _secretaria_id from public.usuarios u where u.id = auth.uid();
  if _secretaria_id is null then
    select s.id into _secretaria_id from public.secretarias s order by s.created_at limit 1;
  end if;
  if _secretaria_id is null then
    raise exception 'Secretaria não localizada para a sequência geral.';
  end if;
  return _secretaria_id;
end;
$$;

-- ------------------------------------------------------------------- RPCs
-- Salvar rascunho (não consome número). Sem p_id cria; com p_id edita o
-- próprio rascunho (ou quem tem oficio.gerenciar no escopo).
create or replace function public.oficio_salvar_rascunho(
  p_id uuid default null,
  p_tipo text default 'secretaria',
  p_unidade_id uuid default null,
  p_assunto text default null,
  p_destinatario text default null,
  p_observacao text default null,
  p_prazo_resposta date default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _o public.oficios;
  _secretaria_id uuid;
  _permissao text;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.';
  end if;
  if length(trim(coalesce(p_assunto, ''))) < 3 then
    raise exception 'Assunto é obrigatório (mínimo 3 caracteres).';
  end if;
  if length(trim(coalesce(p_destinatario, ''))) < 2 then
    raise exception 'Destinatário é obrigatório.';
  end if;
  _permissao := case when p_tipo = 'unidade'
                     then 'oficio.emitir_unidade' else 'oficio.emitir_secretaria' end;
  _secretaria_id := public.oficio_validar_emissor(p_tipo, p_unidade_id, _permissao);
  if p_id is null then
    insert into public.oficios (
      tipo, secretaria_id, unidade_id, assunto, destinatario, observacao,
      prazo_resposta, created_by, updated_by
    ) values (
      p_tipo, _secretaria_id, p_unidade_id,
      upper(trim(p_assunto)), upper(trim(p_destinatario)),
      nullif(trim(coalesce(p_observacao, '')), ''),
      p_prazo_resposta, auth.uid(), auth.uid()
    )
    returning * into _o;
    perform public.oficio_registrar(_o.id, 'rascunho_criado',
      jsonb_build_object('tipo', _o.tipo, 'unidade_id', _o.unidade_id));
  else
    select * into _o from public.oficios
    where id = p_id and deleted_at is null for update;
    if not found then
      raise exception 'Rascunho não encontrado.';
    end if;
    if _o.situacao <> 'rascunho' then
      raise exception 'Somente rascunho pode ser editado; ofício emitido não muda.';
    end if;
    if _o.created_by is distinct from auth.uid()
       and not public.oficio_pode(auth.uid(), 'oficio.gerenciar', _o.unidade_id) then
      raise exception 'Sem permissão para editar este rascunho.';
    end if;
    update public.oficios set
      tipo = p_tipo, secretaria_id = _secretaria_id, unidade_id = p_unidade_id,
      assunto = upper(trim(p_assunto)), destinatario = upper(trim(p_destinatario)),
      observacao = nullif(trim(coalesce(p_observacao, '')), ''),
      prazo_resposta = p_prazo_resposta,
      updated_by = auth.uid(), updated_at = now()
    where id = p_id
    returning * into _o;
    perform public.oficio_registrar(_o.id, 'rascunho_editado',
      jsonb_build_object('tipo', _o.tipo, 'unidade_id', _o.unidade_id));
  end if;
  return public.oficio_json(_o);
end;
$$;

-- Emitir: atribui o próximo número da sequência (ano corrente em
-- America/Sao_Paulo) de forma transacional e idempotente.
-- p_ano só pode diferir do ano corrente para MASTER (ajuste/teste de
-- virada de ano), sempre auditado.
create or replace function public.oficio_emitir(
  p_id uuid default null,
  p_tipo text default 'secretaria',
  p_unidade_id uuid default null,
  p_assunto text default null,
  p_destinatario text default null,
  p_observacao text default null,
  p_prazo_resposta date default null,
  p_idempotency_key uuid default null,
  p_ano integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _o public.oficios;
  _secretaria_id uuid;
  _permissao text;
  _ano integer;
  _ano_corrente integer;
  _numero integer;
  _chave text;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.';
  end if;
  -- Idempotência: repetir a mesma emissão devolve o mesmo ofício.
  if p_idempotency_key is not null then
    select * into _o from public.oficios where idempotency_key = p_idempotency_key;
    if found then
      return public.oficio_json(_o);
    end if;
  end if;
  if p_id is not null then
    select * into _o from public.oficios
    where id = p_id and deleted_at is null for update;
    if not found then
      raise exception 'Ofício não encontrado.';
    end if;
    if _o.situacao = 'emitido' then
      return public.oficio_json(_o); -- já emitido: não consome outro número
    end if;
    if _o.situacao = 'cancelado' then
      raise exception 'Ofício cancelado não pode ser emitido de novo.';
    end if;
    if _o.created_by is distinct from auth.uid()
       and not public.oficio_pode(auth.uid(), 'oficio.gerenciar', _o.unidade_id) then
      raise exception 'Sem permissão para emitir este rascunho.';
    end if;
    p_tipo := _o.tipo;
    p_unidade_id := _o.unidade_id;
    p_assunto := coalesce(nullif(trim(coalesce(p_assunto, '')), ''), _o.assunto);
    p_destinatario := coalesce(nullif(trim(coalesce(p_destinatario, '')), ''), _o.destinatario);
    p_observacao := coalesce(p_observacao, _o.observacao);
    p_prazo_resposta := coalesce(p_prazo_resposta, _o.prazo_resposta);
  end if;
  if length(trim(coalesce(p_assunto, ''))) < 3 then
    raise exception 'Assunto é obrigatório (mínimo 3 caracteres).';
  end if;
  if length(trim(coalesce(p_destinatario, ''))) < 2 then
    raise exception 'Destinatário é obrigatório.';
  end if;
  _permissao := case when p_tipo = 'unidade'
                     then 'oficio.emitir_unidade' else 'oficio.emitir_secretaria' end;
  _secretaria_id := public.oficio_validar_emissor(p_tipo, p_unidade_id, _permissao);
  _ano_corrente := extract(year from (now() at time zone 'America/Sao_Paulo'))::integer;
  _ano := coalesce(p_ano, _ano_corrente);
  if _ano <> _ano_corrente and not public.is_master(auth.uid()) then
    raise exception 'Ano de emissão diferente do corrente só para MASTER.';
  end if;
  -- Trava por sequência: emissões simultâneas entram em fila, sem colisão.
  _chave := 'oficio:' || p_tipo || ':' ||
            coalesce(p_unidade_id::text, _secretaria_id::text) || ':' || _ano::text;
  perform pg_advisory_xact_lock(hashtext(_chave));
  if p_tipo = 'secretaria' then
    insert into public.oficio_sequencias (tipo, secretaria_id, ano, ultimo)
    values ('secretaria', _secretaria_id, _ano, 1)
    on conflict (secretaria_id, ano) where tipo = 'secretaria'
    do update set ultimo = public.oficio_sequencias.ultimo + 1, updated_at = now()
    returning ultimo into _numero;
  else
    insert into public.oficio_sequencias (tipo, secretaria_id, unidade_id, ano, ultimo)
    values ('unidade', _secretaria_id, p_unidade_id, _ano, 1)
    on conflict (unidade_id, ano) where tipo = 'unidade'
    do update set ultimo = public.oficio_sequencias.ultimo + 1, updated_at = now()
    returning ultimo into _numero;
  end if;
  if p_id is null then
    insert into public.oficios (
      tipo, secretaria_id, unidade_id, ano, numero, assunto, destinatario,
      observacao, situacao, acompanhamento, prazo_resposta, idempotency_key,
      created_by, updated_by, emitido_em, emitido_por
    ) values (
      p_tipo, _secretaria_id, p_unidade_id, _ano, _numero,
      upper(trim(p_assunto)), upper(trim(p_destinatario)),
      nullif(trim(coalesce(p_observacao, '')), ''),
      'emitido', 'aguardando_resposta', p_prazo_resposta, p_idempotency_key,
      auth.uid(), auth.uid(), now(), auth.uid()
    )
    returning * into _o;
  else
    update public.oficios set
      secretaria_id = _secretaria_id, ano = _ano, numero = _numero,
      assunto = upper(trim(p_assunto)), destinatario = upper(trim(p_destinatario)),
      observacao = nullif(trim(coalesce(p_observacao, '')), ''),
      situacao = 'emitido', acompanhamento = 'aguardando_resposta',
      prazo_resposta = p_prazo_resposta,
      idempotency_key = coalesce(idempotency_key, p_idempotency_key),
      updated_by = auth.uid(), updated_at = now(),
      emitido_em = now(), emitido_por = auth.uid()
    where id = p_id
    returning * into _o;
  end if;
  perform public.oficio_registrar(_o.id, 'emitido', jsonb_build_object(
    'tipo', _o.tipo, 'ano', _o.ano, 'numero', _o.numero,
    'unidade_id', _o.unidade_id,
    'ano_ajustado', case when _ano <> _ano_corrente then _ano else null end
  ));
  return public.oficio_json(_o);
end;
$$;

-- Cancelar ofício emitido: número fica queimado, nunca reutilizado.
create or replace function public.oficio_cancelar(p_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _o public.oficios;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Motivo do cancelamento é obrigatório.';
  end if;
  select * into _o from public.oficios
  where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'Ofício não encontrado.';
  end if;
  if _o.situacao <> 'emitido' then
    raise exception 'Somente ofício emitido pode ser cancelado.';
  end if;
  if not public.oficio_pode(auth.uid(), 'oficio.cancelar', _o.unidade_id) then
    raise exception 'Sem permissão para cancelar este ofício.';
  end if;
  update public.oficios set
    situacao = 'cancelado', acompanhamento = null,
    cancelado_em = now(), cancelado_por = auth.uid(),
    motivo_cancelamento = trim(p_motivo),
    updated_by = auth.uid(), updated_at = now()
  where id = p_id
  returning * into _o;
  perform public.oficio_registrar(_o.id, 'cancelado', jsonb_build_object(
    'tipo', _o.tipo, 'ano', _o.ano, 'numero', _o.numero, 'motivo', trim(p_motivo)
  ));
  return public.oficio_json(_o);
end;
$$;

-- Descartar rascunho (exclusão lógica; nenhum número foi consumido).
create or replace function public.oficio_excluir_rascunho(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _o public.oficios;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.';
  end if;
  select * into _o from public.oficios
  where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'Rascunho não encontrado.';
  end if;
  if _o.situacao <> 'rascunho' then
    raise exception 'Ofício emitido/cancelado nunca é excluído; cancele se preciso.';
  end if;
  if _o.created_by is distinct from auth.uid()
     and not public.oficio_pode(auth.uid(), 'oficio.gerenciar', _o.unidade_id) then
    raise exception 'Sem permissão para descartar este rascunho.';
  end if;
  update public.oficios set deleted_at = now(), updated_by = auth.uid(), updated_at = now()
  where id = p_id
  returning * into _o;
  perform public.oficio_registrar(_o.id, 'rascunho_descartado',
    jsonb_build_object('tipo', _o.tipo, 'unidade_id', _o.unidade_id));
  return public.oficio_json(_o);
end;
$$;

-- Acompanhamento simples: aguardando resposta / respondido / arquivado.
create or replace function public.oficio_acompanhar(
  p_id uuid, p_acompanhamento text, p_prazo_resposta date default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  _o public.oficios;
begin
  if auth.uid() is null then
    raise exception 'Sessão não autenticada.';
  end if;
  if p_acompanhamento not in ('aguardando_resposta', 'respondido', 'arquivado') then
    raise exception 'Acompanhamento inválido: %', p_acompanhamento;
  end if;
  select * into _o from public.oficios
  where id = p_id and deleted_at is null for update;
  if not found then
    raise exception 'Ofício não encontrado.';
  end if;
  if _o.situacao <> 'emitido' then
    raise exception 'Acompanhamento só vale para ofício emitido.';
  end if;
  if not public.oficio_pode(auth.uid(), 'oficio.acompanhar', _o.unidade_id) then
    raise exception 'Sem permissão para acompanhar este ofício.';
  end if;
  update public.oficios set
    acompanhamento = p_acompanhamento,
    prazo_resposta = coalesce(p_prazo_resposta, prazo_resposta),
    respondido_em = case when p_acompanhamento = 'respondido' then now()
                         when p_acompanhamento = 'aguardando_resposta' then null
                         else respondido_em end,
    updated_by = auth.uid(), updated_at = now()
  where id = p_id
  returning * into _o;
  perform public.oficio_registrar(_o.id, 'acompanhamento', jsonb_build_object(
    'tipo', _o.tipo, 'ano', _o.ano, 'numero', _o.numero,
    'acompanhamento', p_acompanhamento, 'prazo_resposta', _o.prazo_resposta
  ));
  return public.oficio_json(_o);
end;
$$;

-- Resumo para a tela: último/próximo número e contagens, no escopo.
create or replace function public.oficio_resumo(p_ano integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  _ano integer;
  _result jsonb;
begin
  if auth.uid() is null
     or not public.oficio_pode(auth.uid(), 'oficio.visualizar', null) then
    raise exception 'Sem permissão para visualizar ofícios.';
  end if;
  _ano := coalesce(p_ano,
    extract(year from (now() at time zone 'America/Sao_Paulo'))::integer);
  select jsonb_build_object(
    'ano', _ano,
    'secretaria', jsonb_build_object(
      'ultimo', coalesce((select max(s.ultimo) from public.oficio_sequencias s
                          where s.tipo = 'secretaria' and s.ano = _ano), 0),
      'proximo', coalesce((select max(s.ultimo) from public.oficio_sequencias s
                           where s.tipo = 'secretaria' and s.ano = _ano), 0) + 1,
      'emitidos', (select count(*) from public.oficios o
                   where o.tipo = 'secretaria' and o.ano = _ano
                     and o.situacao = 'emitido' and o.deleted_at is null),
      'cancelados', (select count(*) from public.oficios o
                     where o.tipo = 'secretaria' and o.ano = _ano
                       and o.situacao = 'cancelado' and o.deleted_at is null)
    ),
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object(
        'unidade_id', un.id, 'unidade_nome', un.nome, 'unidade_sigla', un.sigla,
        'ultimo', coalesce(s.ultimo, 0), 'proximo', coalesce(s.ultimo, 0) + 1,
        'emitidos', (select count(*) from public.oficios o
                     where o.tipo = 'unidade' and o.unidade_id = un.id
                       and o.ano = _ano and o.situacao = 'emitido'
                       and o.deleted_at is null),
        'cancelados', (select count(*) from public.oficios o
                       where o.tipo = 'unidade' and o.unidade_id = un.id
                         and o.ano = _ano and o.situacao = 'cancelado'
                         and o.deleted_at is null)
      ) order by un.nome)
      from public.unidades un
      left join public.oficio_sequencias s
        on s.tipo = 'unidade' and s.unidade_id = un.id and s.ano = _ano
      where un.deleted_at is null and un.status = 'ativa'
        and public.oficio_pode(auth.uid(), 'oficio.visualizar', un.id)
    ), '[]'::jsonb),
    'aguardando_resposta', (
      select count(*) from public.oficios o
      where o.situacao = 'emitido' and o.acompanhamento = 'aguardando_resposta'
        and o.deleted_at is null
        and (o.tipo = 'secretaria'
             or public.oficio_pode(auth.uid(), 'oficio.visualizar', o.unidade_id))
    ),
    'prazo_vencido', (
      select count(*) from public.oficios o
      where o.situacao = 'emitido' and o.acompanhamento = 'aguardando_resposta'
        and o.prazo_resposta is not null
        and o.prazo_resposta < (now() at time zone 'America/Sao_Paulo')::date
        and o.deleted_at is null
        and (o.tipo = 'secretaria'
             or public.oficio_pode(auth.uid(), 'oficio.visualizar', o.unidade_id))
    )
  ) into _result;
  return _result;
end;
$$;

-- --------------------------------------------------------------------- RLS
alter table public.oficios enable row level security;
alter table public.oficios force row level security;
alter table public.oficio_sequencias enable row level security;
alter table public.oficio_sequencias force row level security;
alter table public.oficio_movimentacoes enable row level security;
alter table public.oficio_movimentacoes force row level security;

-- Leitura: secretaria = todos os autorizados veem os números usados;
-- unidade = quem tem escopo nela; rascunho = só o autor (e MASTER).
drop policy if exists oficios_select on public.oficios;
create policy oficios_select on public.oficios
  for select to authenticated
  using (
    deleted_at is null
    and (
      (situacao = 'rascunho'
        and (created_by = auth.uid() or public.is_master(auth.uid())))
      or (situacao <> 'rascunho' and tipo = 'secretaria'
          and public.oficio_pode(auth.uid(), 'oficio.visualizar', null))
      or (situacao <> 'rascunho' and tipo = 'unidade'
          and public.oficio_pode(auth.uid(), 'oficio.visualizar', unidade_id))
    )
  );
-- Sem policy de INSERT/UPDATE/DELETE: escrita somente pelas RPCs acima.

drop policy if exists oficio_movimentacoes_select on public.oficio_movimentacoes;
create policy oficio_movimentacoes_select on public.oficio_movimentacoes
  for select to authenticated
  using (exists (select 1 from public.oficios o where o.id = oficio_id));
-- oficio_sequencias: nenhuma policy (só a RPC oficio_resumo lê).

revoke all on public.oficios from anon, authenticated;
revoke all on public.oficio_sequencias from anon, authenticated;
revoke all on public.oficio_movimentacoes from anon, authenticated;
grant select on public.oficios to authenticated;
grant select on public.oficio_movimentacoes to authenticated;

revoke execute on function public.oficio_no_escopo(uuid, uuid) from public, anon;
revoke execute on function public.oficio_pode(uuid, text, uuid) from public, anon;
revoke execute on function public.oficio_registrar(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.oficio_json(public.oficios) from public, anon, authenticated;
revoke execute on function public.oficio_validar_emissor(text, uuid, text) from public, anon, authenticated;
revoke execute on function public.oficio_salvar_rascunho(uuid, text, uuid, text, text, text, date) from public, anon;
revoke execute on function public.oficio_emitir(uuid, text, uuid, text, text, text, date, uuid, integer) from public, anon;
revoke execute on function public.oficio_cancelar(uuid, text) from public, anon;
revoke execute on function public.oficio_excluir_rascunho(uuid) from public, anon;
revoke execute on function public.oficio_acompanhar(uuid, text, date) from public, anon;
revoke execute on function public.oficio_resumo(integer) from public, anon;
grant execute on function public.oficio_no_escopo(uuid, uuid) to authenticated;
grant execute on function public.oficio_pode(uuid, text, uuid) to authenticated;
grant execute on function public.oficio_salvar_rascunho(uuid, text, uuid, text, text, text, date) to authenticated;
grant execute on function public.oficio_emitir(uuid, text, uuid, text, text, text, date, uuid, integer) to authenticated;
grant execute on function public.oficio_cancelar(uuid, text) to authenticated;
grant execute on function public.oficio_excluir_rascunho(uuid) to authenticated;
grant execute on function public.oficio_acompanhar(uuid, text, date) to authenticated;
grant execute on function public.oficio_resumo(integer) to authenticated;

-- -------------------------------------------------------------- permissões
insert into public.permissoes (codigo, nome, descricao, modulo, categoria, ativa, is_sistema)
values
  ('oficio.visualizar', 'Visualizar ofícios',
   'Ver números e dados dos ofícios da secretaria e das unidades do escopo',
   'documento', 'visualizacao', true, true),
  ('oficio.emitir_secretaria', 'Emitir ofício da secretaria',
   'Gerar número na sequência geral da secretaria a partir da sua unidade',
   'documento', 'criacao', true, true),
  ('oficio.emitir_unidade', 'Emitir ofício da unidade',
   'Gerar número na sequência interna da unidade do escopo',
   'documento', 'criacao', true, true),
  ('oficio.cancelar', 'Cancelar ofício',
   'Cancelar ofício emitido no escopo (número nunca reutilizado)',
   'documento', 'acao', true, true),
  ('oficio.acompanhar', 'Acompanhar ofício',
   'Marcar aguardando resposta, respondido ou arquivado e prazo',
   'documento', 'edicao', true, true),
  ('oficio.exportar', 'Exportar ofícios',
   'Exportar a lista de ofícios do escopo em CSV',
   'documento', 'exportacao', true, true),
  ('oficio.gerenciar', 'Gerenciar ofícios',
   'Editar/descartar rascunho de outro usuário no escopo',
   'documento', 'administracao', true, true)
on conflict (codigo) do nothing;

-- MASTER/GESTOR amplos; DIRETOR/ADMINISTRATIVO emitem e acompanham no
-- escopo; CONSULTA só visualiza números/metadados.
insert into public.perfil_permissoes (perfil_id, permissao_id, concedida)
select pf.id, pe.id, true
from public.perfis pf
join public.permissoes pe on pe.codigo like 'oficio.%'
where pf.codigo in ('MASTER', 'GESTOR')
on conflict (perfil_id, permissao_id) do update set concedida = true;

insert into public.perfil_permissoes (perfil_id, permissao_id, concedida)
select pf.id, pe.id, true
from public.perfis pf
join public.permissoes pe on pe.codigo in (
  'oficio.visualizar', 'oficio.emitir_secretaria', 'oficio.emitir_unidade',
  'oficio.cancelar', 'oficio.acompanhar', 'oficio.exportar'
)
where pf.codigo in ('DIRETOR_UNIDADE', 'ADMINISTRATIVO')
on conflict (perfil_id, permissao_id) do update set concedida = true;

insert into public.perfil_permissoes (perfil_id, permissao_id, concedida)
select pf.id, pe.id, true
from public.perfis pf
join public.permissoes pe on pe.codigo = 'oficio.visualizar'
where pf.codigo = 'CONSULTA'
on conflict (perfil_id, permissao_id) do update set concedida = true;

-- DOWN (reversão manual, não executado):
--   delete from public.perfil_permissoes where permissao_id in
--     (select id from public.permissoes where codigo like 'oficio.%');
--   delete from public.permissoes where codigo like 'oficio.%';
--   drop function if exists public.oficio_resumo(integer);
--   drop function if exists public.oficio_acompanhar(uuid, text, date);
--   drop function if exists public.oficio_excluir_rascunho(uuid);
--   drop function if exists public.oficio_cancelar(uuid, text);
--   drop function if exists public.oficio_emitir(uuid, text, uuid, text, text, text, date, uuid, integer);
--   drop function if exists public.oficio_salvar_rascunho(uuid, text, uuid, text, text, text, date);
--   drop function if exists public.oficio_validar_emissor(text, uuid, text);
--   drop function if exists public.oficio_json(public.oficios);
--   drop function if exists public.oficio_registrar(uuid, text, jsonb);
--   drop function if exists public.oficio_pode(uuid, text, uuid);
--   drop function if exists public.oficio_no_escopo(uuid, uuid);
--   drop table if exists public.oficio_movimentacoes;
--   drop table if exists public.oficio_sequencias;
--   drop table if exists public.oficios;
