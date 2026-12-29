-- Planilha Geral de Servidores — correção 29/12/2026 (proposta 28/12/2026, Parte 1)
-- Migration ADITIVA: cria tabelas novas, RPC de fechamento e policies que
-- faltavam. Nenhuma tabela existente é alterada, nenhum dado é apagado.
-- Reversão (DOWN manual, sem perda de dado operacional):
--   drop function if exists public.planilha_geral_fechar_competencia(uuid,jsonb,jsonb,jsonb);
--   drop table if exists public.planilha_geral_fechamento_financeiro;
--   drop table if exists public.planilha_geral_fechamentos;
--   drop table if exists public.planilha_geral_macro_setores;
--   drop policy if exists piso_cp_select_salarial on public.piso_competencia_profissional;
--   drop policy if exists piso_cp_write_importar on public.piso_competencia_profissional;
-- (o trigger de imutabilidade cai junto com as tabelas de fechamento)

begin;

-- ---------------------------------------------------------------------------
-- 1) Macro-setores editáveis (cadastro). O mapa em código vira só fallback.
-- ---------------------------------------------------------------------------
create table if not exists public.planilha_geral_macro_setores (
  codigo text primary key,
  rotulo text not null,
  ordem integer not null default 99,
  setores text[] not null default '{}',
  unidades text[] not null default '{}',
  unidade_exata text,
  observacao text not null default '',
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.planilha_geral_macro_setores enable row level security;
alter table public.planilha_geral_macro_setores force row level security;

drop policy if exists pg_macro_select on public.planilha_geral_macro_setores;
create policy pg_macro_select on public.planilha_geral_macro_setores
  for select to authenticated
  using (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'relatorio.visualizar'));

drop policy if exists pg_macro_write on public.planilha_geral_macro_setores;
create policy pg_macro_write on public.planilha_geral_macro_setores
  for all to authenticated
  using (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'configuracao.editar'))
  with check (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'configuracao.editar'));

insert into public.planilha_geral_macro_setores (codigo, rotulo, ordem, setores, unidades, unidade_exata, observacao) values
  ('HMO','HMO',1,'{}',array['HOSPITAL MUNICIPAL'],null,'Unidade HOSPITAL MUNICIPAL DE ORIXIMINA.'),
  ('LAB','LAB',2,'{}','{}','LABORATORIO MUNICIPAL','Unidade LABORATORIO MUNICIPAL (o setor de análises de água da VISA continua na VISA).'),
  ('VISA','VISA',3,'{}',array['VIGILANCIA SANITARIA'],null,'Unidade UNIDADE VIGILANCIA SANITARIA ORIXIMINA (inclui endemias, epidemiologia e CTA).'),
  ('CAPS','CAPS',4,'{}',array['PSICOSSOCIAL','CAPS'],null,'Unidade CENTRO DE ATENCAO PSICOSSOCIAL (CAPS II).'),
  ('HMSDS','HMSDS',5,'{}',array['MATERNIDADE','SAO DOMINGOS'],null,'Unidade HOSPITAL MATERNIDADE SAO DOMINGOS SAVIO.'),
  ('CER','CER',6,'{}',array['REABILITACAO'],null,'Unidade CENTRO ESPECIALIZADO EM REABILITACAO II (CER II).'),
  ('SAMU','SAMU',7,'{}',array['ATENDIMENTO MOVEL','SAMU'],null,'Unidade SERVICO DE ATENDIMENTO MOVEL DE URGENCIA (SAMU).'),
  ('AB','AB',8,'{}',array['ATENCAO BASICA','AGENTE COMUNITARIO'],null,'Unidades ATENÇÃO BÁSICA + PROGRAMA DE AGENTE COMUNITARIO DE SAUDE (PACS).'),
  ('TFD_REG','TFD REG',9,'{}',array['CONTROLE AVALIACAO'],null,'Unidade CONTROLE AVALIACAO E AUDITORIA (TFD, casas de apoio e regulação).'),
  ('CONTABILIDADE','CONTABILIDADE',10,array['CONTABILIDADE','TESOURARIA'],'{}',null,'Setores DIRETORIA DE CONTABILIDADE e TESOURARIA DO FUNDO MUNICIPAL DE SAUDE (unidade SMS).'),
  ('PLANEJAMENTO','PLANEJAMENTO',11,array['PLANEJAMENTO'],array['PLANEJAMENTO'],null,'SEM FONTE NO CADASTRO: não há unidade/setor de Planejamento; quem está na SMS sem setor cai em SEM MACRO-SETOR.'),
  ('DIR_ADM','DIR. ADM.',12,array['DIVISAO ADMINISTRATIVO','ALMOXARIFADO','ASSESSORIA'],array['ALMOXARIFADO'],null,'Setores DIVISAO ADMINISTRATIVO e ASSESSORIA JURIDICA (SMS) + unidade ALMOXARIFADO CENTRAL DE MEDICAMENTOS.'),
  ('GABINETE','GABINETE',13,array['GABINETE'],'{}',null,'Setor GABINETE DA SECRETARIO (A) (unidade SMS).'),
  ('CONSELHO_SAUDE','CONSELHO DE SAÚDE',14,array['CONSELHO'],array['CONSELHO'],null,'SEM FONTE NO CADASTRO: não há unidade/setor do Conselho de Saúde.'),
  ('SEM_MACRO','SEM MACRO-SETOR',15,'{}','{}',null,'Resíduo tratado: SMS sem setor informado e ASSISTENCIA A SAUDE. Coluna adicional para o total fechar; lotar no cadastro.')
on conflict (codigo) do nothing;

-- ---------------------------------------------------------------------------
-- 2) Fechamento mensal imutável/versionado.
--    Quantitativo e financeiro em tabelas separadas: o financeiro só é
--    legível com permissão salarial (mesma trava das abas salariais).
-- ---------------------------------------------------------------------------
create table if not exists public.planilha_geral_fechamentos (
  id uuid primary key default gen_random_uuid(),
  competencia_id uuid references public.competencias(id),
  ano integer not null,
  mes integer not null check (mes between 1 and 12),
  versao integer not null check (versao >= 1),
  origem text not null default 'fechamento' check (origem in ('fechamento','historico_importado')),
  dados_quantitativo jsonb not null,
  totais jsonb not null default '{}'::jsonb,
  hash text not null,
  fechado_por uuid,
  fechado_por_nome text,
  fechado_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (ano, mes, versao)
);

create table if not exists public.planilha_geral_fechamento_financeiro (
  fechamento_id uuid primary key references public.planilha_geral_fechamentos(id),
  dados_financeiro jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.planilha_geral_fechamentos enable row level security;
alter table public.planilha_geral_fechamentos force row level security;
alter table public.planilha_geral_fechamento_financeiro enable row level security;
alter table public.planilha_geral_fechamento_financeiro force row level security;

drop policy if exists pg_fech_select on public.planilha_geral_fechamentos;
create policy pg_fech_select on public.planilha_geral_fechamentos
  for select to authenticated
  using (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'relatorio.visualizar'));

-- Sem policy de INSERT/UPDATE/DELETE: escrita só pela RPC (security definer).
drop policy if exists pg_fech_fin_select on public.planilha_geral_fechamento_financeiro;
create policy pg_fech_fin_select on public.planilha_geral_fechamento_financeiro
  for select to authenticated
  using (
    public.is_master(auth.uid())
    or public.has_permission(auth.uid(), 'piso.visualizar')
    or public.has_permission(auth.uid(), 'profissional.dados_salariais')
  );

-- Imutabilidade: nem UPDATE nem DELETE, para ninguém (nova versão em vez disso).
create or replace function public.planilha_geral_fechamento_imutavel()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Fechamento da Planilha Geral é imutável: reabra a competência e feche de novo para gerar nova versão.';
end;
$$;

drop trigger if exists tg_pg_fech_imutavel on public.planilha_geral_fechamentos;
create trigger tg_pg_fech_imutavel
  before update or delete on public.planilha_geral_fechamentos
  for each row execute function public.planilha_geral_fechamento_imutavel();

drop trigger if exists tg_pg_fech_fin_imutavel on public.planilha_geral_fechamento_financeiro;
create trigger tg_pg_fech_fin_imutavel
  before update or delete on public.planilha_geral_fechamento_financeiro
  for each row execute function public.planilha_geral_fechamento_imutavel();

-- RPC transacional de fechamento. Quem fecha: MASTER ou competencia.encerrar.
-- Financeiro só entra se quem fecha tem permissão salarial.
create or replace function public.planilha_geral_fechar_competencia(
  p_competencia_id uuid,
  p_dados_quantitativo jsonb,
  p_dados_financeiro jsonb,
  p_totais jsonb
)
returns public.planilha_geral_fechamentos
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_comp public.competencias%rowtype;
  v_versao integer;
  v_hash text;
  v_nome text;
  v_row public.planilha_geral_fechamentos%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária para fechar a competência.';
  end if;
  if not (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'competencia.encerrar')) then
    raise exception 'Sem permissão para fechar competência (competencia.encerrar).';
  end if;
  if p_dados_financeiro is not null and not (
    public.is_master(auth.uid())
    or public.has_permission(auth.uid(), 'piso.visualizar')
    or public.has_permission(auth.uid(), 'profissional.dados_salariais')
  ) then
    raise exception 'Sem permissão salarial: o fechamento não pode incluir o bloco financeiro.';
  end if;
  select * into v_comp from public.competencias where id = p_competencia_id and deleted_at is null;
  if not found then
    raise exception 'Competência não encontrada.';
  end if;
  if p_dados_quantitativo is null or not (p_dados_quantitativo ? 'dados') then
    raise exception 'Payload quantitativo inválido.';
  end if;

  -- Serializa fechamentos da mesma competência (versão sem colisão).
  perform pg_advisory_xact_lock(hashtext('planilha_geral_fechamento_' || v_comp.ano || '_' || v_comp.mes));
  select coalesce(max(versao), 0) + 1 into v_versao
    from public.planilha_geral_fechamentos where ano = v_comp.ano and mes = v_comp.mes;

  v_hash := encode(extensions.digest(
    coalesce(p_dados_quantitativo::text,'') || '|' || coalesce(p_dados_financeiro::text,''),
    'sha256'), 'hex');
  select nome_completo into v_nome from public.usuarios where id = auth.uid();

  insert into public.planilha_geral_fechamentos
    (competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por, fechado_por_nome)
  values
    (v_comp.id, v_comp.ano, v_comp.mes, v_versao, 'fechamento',
     p_dados_quantitativo, coalesce(p_totais, '{}'::jsonb), v_hash, auth.uid(), v_nome)
  returning * into v_row;

  if p_dados_financeiro is not null then
    insert into public.planilha_geral_fechamento_financeiro (fechamento_id, dados_financeiro)
    values (v_row.id, p_dados_financeiro);
  end if;

  return v_row;
end;
$$;

revoke all on function public.planilha_geral_fechar_competencia(uuid,jsonb,jsonb,jsonb) from public;
grant execute on function public.planilha_geral_fechar_competencia(uuid,jsonb,jsonb,jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) piso_competencia_profissional tinha RLS ligada e NENHUMA policy:
--    ninguém lia pelo cliente. Policy de leitura com a mesma trava
--    salarial do piso_enfermagem, escopada pela unidade da linha;
--    escrita só com piso.importar (igual ao piso_enfermagem).
-- ---------------------------------------------------------------------------
drop policy if exists piso_cp_select_salarial on public.piso_competencia_profissional;
create policy piso_cp_select_salarial on public.piso_competencia_profissional
  for select to authenticated
  using (
    public.is_master(auth.uid())
    or public.has_permission(auth.uid(), 'piso.visualizar', unidade_id)
    or public.has_permission(auth.uid(), 'profissional.dados_salariais', unidade_id)
    or public.has_permission(auth.uid(), 'piso.visualizar')
    or public.has_permission(auth.uid(), 'profissional.dados_salariais')
  );

drop policy if exists piso_cp_write_importar on public.piso_competencia_profissional;
create policy piso_cp_write_importar on public.piso_competencia_profissional
  for all to authenticated
  using (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'piso.importar'))
  with check (public.is_master(auth.uid()) or public.has_permission(auth.uid(), 'piso.importar'));

-- ---------------------------------------------------------------------------
-- 4) Histórico jan–abr/2026 importado do modelo institucional, rotulado,
--    sem recálculo. Maio/2026 fora: parcial/inconsistente no modelo.
--    Quantitativo mensal não existe no modelo e não foi inventado.
-- ---------------------------------------------------------------------------

with ins as (
  insert into public.planilha_geral_fechamentos
    (competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por_nome)
  values (null, 2026, 1, 1, 'historico_importado', '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 1}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}'::jsonb, '{"historico": true, "folhaGeralBruto": 3839481.7499999995, "folhaGeralLiquido": 3106955.6300000004, "pisoGeral": 345534.87}'::jsonb,
          encode(extensions.digest('{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 1}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}' || '|' || '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 1}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 1, "rotulo": "JANEIRO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 270687.1, "prestadoresLiquido": 296225.75, "fopagBruto": 1350205.23, "fopagLiquido": 1029751.67}, {"setor": "CAPS II", "prestadoresBruto": 29370.88, "prestadoresLiquido": 27902.34, "fopagBruto": 19661.75, "fopagLiquido": 13689.81}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 34987.06, "prestadoresLiquido": 33237.7, "fopagBruto": 70928.98, "fopagLiquido": 49401.64}, {"setor": "HMO", "prestadoresBruto": 481656.66, "prestadoresLiquido": 457573.77, "fopagBruto": 528706.2, "fopagLiquido": 357902.37}, {"setor": "HMSDS", "prestadoresBruto": 143816.52, "prestadoresLiquido": 135454.29, "fopagBruto": 166880.6, "fopagLiquido": 117582.11}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 57840.44, "prestadoresLiquido": 54948.41, "fopagBruto": 56847.02, "fopagLiquido": 36605.87}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 39640.28, "prestadoresLiquido": 37658.26, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 44541.82, "prestadoresLiquido": 42314.75, "fopagBruto": 80423.9, "fopagLiquido": 64953.55}, {"setor": "SAMU", "prestadoresBruto": 10745.52, "prestadoresLiquido": 10208.25, "fopagBruto": 67091.8, "fopagLiquido": 43991.64}, {"setor": "TFD", "prestadoresBruto": 24505.06, "prestadoresLiquido": 23842, "fopagBruto": 47304.73, "fopagLiquido": 33558.48}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 42842.8, "prestadoresLiquido": 40700.65, "fopagBruto": 258765.39, "fopagLiquido": 190536.73}], "total": {"prestadoresBruto": 1180634.1400000001, "prestadoresLiquido": 1160066.17, "fopagBruto": 2658847.6099999994, "fopagLiquido": 1946889.4600000004, "geralBruto": 3839481.7499999995, "geralLiquido": 3106955.6300000004}}, "pisoMes": {"prestadores": 238072.85, "fopag": 107462.02, "geral": 345534.87}}', 'sha256'), 'hex'),
          'HISTÓRICO IMPORTADO DO MODELO')
  on conflict (ano, mes, versao) do nothing
  returning id
)
insert into public.planilha_geral_fechamento_financeiro (fechamento_id, dados_financeiro)
select id, '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 1}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 1, "rotulo": "JANEIRO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 270687.1, "prestadoresLiquido": 296225.75, "fopagBruto": 1350205.23, "fopagLiquido": 1029751.67}, {"setor": "CAPS II", "prestadoresBruto": 29370.88, "prestadoresLiquido": 27902.34, "fopagBruto": 19661.75, "fopagLiquido": 13689.81}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 34987.06, "prestadoresLiquido": 33237.7, "fopagBruto": 70928.98, "fopagLiquido": 49401.64}, {"setor": "HMO", "prestadoresBruto": 481656.66, "prestadoresLiquido": 457573.77, "fopagBruto": 528706.2, "fopagLiquido": 357902.37}, {"setor": "HMSDS", "prestadoresBruto": 143816.52, "prestadoresLiquido": 135454.29, "fopagBruto": 166880.6, "fopagLiquido": 117582.11}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 57840.44, "prestadoresLiquido": 54948.41, "fopagBruto": 56847.02, "fopagLiquido": 36605.87}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 39640.28, "prestadoresLiquido": 37658.26, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 44541.82, "prestadoresLiquido": 42314.75, "fopagBruto": 80423.9, "fopagLiquido": 64953.55}, {"setor": "SAMU", "prestadoresBruto": 10745.52, "prestadoresLiquido": 10208.25, "fopagBruto": 67091.8, "fopagLiquido": 43991.64}, {"setor": "TFD", "prestadoresBruto": 24505.06, "prestadoresLiquido": 23842, "fopagBruto": 47304.73, "fopagLiquido": 33558.48}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 42842.8, "prestadoresLiquido": 40700.65, "fopagBruto": 258765.39, "fopagLiquido": 190536.73}], "total": {"prestadoresBruto": 1180634.1400000001, "prestadoresLiquido": 1160066.17, "fopagBruto": 2658847.6099999994, "fopagLiquido": 1946889.4600000004, "geralBruto": 3839481.7499999995, "geralLiquido": 3106955.6300000004}}, "pisoMes": {"prestadores": 238072.85, "fopag": 107462.02, "geral": 345534.87}}'::jsonb from ins
on conflict (fechamento_id) do nothing;

with ins as (
  insert into public.planilha_geral_fechamentos
    (competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por_nome)
  values (null, 2026, 2, 1, 'historico_importado', '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 2}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}'::jsonb, '{"historico": true, "folhaGeralBruto": 3821964.83, "folhaGeralLiquido": 3102347.62, "pisoGeral": 336040.06}'::jsonb,
          encode(extensions.digest('{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 2}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}' || '|' || '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 2}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 2, "rotulo": "FEVEREIRO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 282510.91, "prestadoresLiquido": 308913.17, "fopagBruto": 1358092.75, "fopagLiquido": 1037242.16}, {"setor": "CAPS II", "prestadoresBruto": 28913.74, "prestadoresLiquido": 27468.65, "fopagBruto": 30053.49, "fopagLiquido": 23810.71}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 34857.3, "prestadoresLiquido": 33144.42, "fopagBruto": 68180.5, "fopagLiquido": 49393.84}, {"setor": "HMO", "prestadoresBruto": 452247.17, "prestadoresLiquido": 429634.85, "fopagBruto": 520349.54, "fopagLiquido": 355139.67}, {"setor": "HMSDS", "prestadoresBruto": 133985.22, "prestadoresLiquido": 126114.62, "fopagBruto": 162961.69, "fopagLiquido": 116997.8}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 61321.09, "prestadoresLiquido": 58255.05, "fopagBruto": 55037.69, "fopagLiquido": 35009.4}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 33640.7, "prestadoresLiquido": 31958.66, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 45300.76, "prestadoresLiquido": 43035.71, "fopagBruto": 94228.57, "fopagLiquido": 78367.77}, {"setor": "SAMU", "prestadoresBruto": 9323.84, "prestadoresLiquido": 8857.65, "fopagBruto": 69012.75, "fopagLiquido": 44305.12}, {"setor": "TFD", "prestadoresBruto": 28794.01, "prestadoresLiquido": 27916.61, "fopagBruto": 49131.22, "fopagLiquido": 35209.24}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 41325.68, "prestadoresLiquido": 39259.39, "fopagBruto": 250664.2, "fopagLiquido": 183397.54}], "total": {"prestadoresBruto": 1152220.4199999997, "prestadoresLiquido": 1134558.78, "fopagBruto": 2669744.41, "fopagLiquido": 1967788.8400000003, "geralBruto": 3821964.83, "geralLiquido": 3102347.62}}, "pisoMes": {"prestadores": 228578.04, "fopag": 107462.02, "geral": 336040.06}}', 'sha256'), 'hex'),
          'HISTÓRICO IMPORTADO DO MODELO')
  on conflict (ano, mes, versao) do nothing
  returning id
)
insert into public.planilha_geral_fechamento_financeiro (fechamento_id, dados_financeiro)
select id, '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 2}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 2, "rotulo": "FEVEREIRO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 282510.91, "prestadoresLiquido": 308913.17, "fopagBruto": 1358092.75, "fopagLiquido": 1037242.16}, {"setor": "CAPS II", "prestadoresBruto": 28913.74, "prestadoresLiquido": 27468.65, "fopagBruto": 30053.49, "fopagLiquido": 23810.71}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 34857.3, "prestadoresLiquido": 33144.42, "fopagBruto": 68180.5, "fopagLiquido": 49393.84}, {"setor": "HMO", "prestadoresBruto": 452247.17, "prestadoresLiquido": 429634.85, "fopagBruto": 520349.54, "fopagLiquido": 355139.67}, {"setor": "HMSDS", "prestadoresBruto": 133985.22, "prestadoresLiquido": 126114.62, "fopagBruto": 162961.69, "fopagLiquido": 116997.8}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 61321.09, "prestadoresLiquido": 58255.05, "fopagBruto": 55037.69, "fopagLiquido": 35009.4}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 33640.7, "prestadoresLiquido": 31958.66, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 45300.76, "prestadoresLiquido": 43035.71, "fopagBruto": 94228.57, "fopagLiquido": 78367.77}, {"setor": "SAMU", "prestadoresBruto": 9323.84, "prestadoresLiquido": 8857.65, "fopagBruto": 69012.75, "fopagLiquido": 44305.12}, {"setor": "TFD", "prestadoresBruto": 28794.01, "prestadoresLiquido": 27916.61, "fopagBruto": 49131.22, "fopagLiquido": 35209.24}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 41325.68, "prestadoresLiquido": 39259.39, "fopagBruto": 250664.2, "fopagLiquido": 183397.54}], "total": {"prestadoresBruto": 1152220.4199999997, "prestadoresLiquido": 1134558.78, "fopagBruto": 2669744.41, "fopagLiquido": 1967788.8400000003, "geralBruto": 3821964.83, "geralLiquido": 3102347.62}}, "pisoMes": {"prestadores": 228578.04, "fopag": 107462.02, "geral": 336040.06}}'::jsonb from ins
on conflict (fechamento_id) do nothing;

with ins as (
  insert into public.planilha_geral_fechamentos
    (competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por_nome)
  values (null, 2026, 3, 1, 'historico_importado', '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 3}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}'::jsonb, '{"historico": true, "folhaGeralBruto": 3899543.36, "folhaGeralLiquido": 3171893.58, "pisoGeral": 330499.52}'::jsonb,
          encode(extensions.digest('{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 3}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}' || '|' || '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 3}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 3, "rotulo": "MARÇO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 284146.46, "prestadoresLiquido": 310466.95, "fopagBruto": 1356509.52, "fopagLiquido": 1035649.06}, {"setor": "CAPS II", "prestadoresBruto": 27576.04, "prestadoresLiquido": 26197.24, "fopagBruto": 26994.82, "fopagLiquido": 20741.48}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 41666.9, "prestadoresLiquido": 39583.54, "fopagBruto": 68342.45, "fopagLiquido": 49127.4}, {"setor": "HMO", "prestadoresBruto": 480949.81, "prestadoresLiquido": 456902.21, "fopagBruto": 533978.52, "fopagLiquido": 366932.16}, {"setor": "HMSDS", "prestadoresBruto": 136898.08, "prestadoresLiquido": 128881.79, "fopagBruto": 173933.02, "fopagLiquido": 127561.06}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 63221.21, "prestadoresLiquido": 60060.14, "fopagBruto": 55116.26, "fopagLiquido": 34433.29}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 38864.42, "prestadoresLiquido": 36921.19, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 45982.04, "prestadoresLiquido": 43682.95, "fopagBruto": 102608.72, "fopagLiquido": 85470.22}, {"setor": "SAMU", "prestadoresBruto": 8873.84, "prestadoresLiquido": 8430.15, "fopagBruto": 75091.18, "fopagLiquido": 48959.62}, {"setor": "TFD", "prestadoresBruto": 27702.74, "prestadoresLiquido": 26879.8, "fopagBruto": 50711.53, "fopagLiquido": 36589.83}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 42530.12, "prestadoresLiquido": 40403.61, "fopagBruto": 245813.67, "fopagLiquido": 179104.3}], "total": {"prestadoresBruto": 1198411.6600000001, "prestadoresLiquido": 1178409.57, "fopagBruto": 2701131.6999999997, "fopagLiquido": 1993484.0100000002, "geralBruto": 3899543.36, "geralLiquido": 3171893.58}}, "pisoMes": {"prestadores": 228908.5, "fopag": 101591.02, "geral": 330499.52}}', 'sha256'), 'hex'),
          'HISTÓRICO IMPORTADO DO MODELO')
  on conflict (ano, mes, versao) do nothing
  returning id
)
insert into public.planilha_geral_fechamento_financeiro (fechamento_id, dados_financeiro)
select id, '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 3}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 3, "rotulo": "MARÇO", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 284146.46, "prestadoresLiquido": 310466.95, "fopagBruto": 1356509.52, "fopagLiquido": 1035649.06}, {"setor": "CAPS II", "prestadoresBruto": 27576.04, "prestadoresLiquido": 26197.24, "fopagBruto": 26994.82, "fopagLiquido": 20741.48}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 41666.9, "prestadoresLiquido": 39583.54, "fopagBruto": 68342.45, "fopagLiquido": 49127.4}, {"setor": "HMO", "prestadoresBruto": 480949.81, "prestadoresLiquido": 456902.21, "fopagBruto": 533978.52, "fopagLiquido": 366932.16}, {"setor": "HMSDS", "prestadoresBruto": 136898.08, "prestadoresLiquido": 128881.79, "fopagBruto": 173933.02, "fopagLiquido": 127561.06}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 63221.21, "prestadoresLiquido": 60060.14, "fopagBruto": 55116.26, "fopagLiquido": 34433.29}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 38864.42, "prestadoresLiquido": 36921.19, "fopagBruto": 12032.01, "fopagLiquido": 8915.59}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 45982.04, "prestadoresLiquido": 43682.95, "fopagBruto": 102608.72, "fopagLiquido": 85470.22}, {"setor": "SAMU", "prestadoresBruto": 8873.84, "prestadoresLiquido": 8430.15, "fopagBruto": 75091.18, "fopagLiquido": 48959.62}, {"setor": "TFD", "prestadoresBruto": 27702.74, "prestadoresLiquido": 26879.8, "fopagBruto": 50711.53, "fopagLiquido": 36589.83}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 42530.12, "prestadoresLiquido": 40403.61, "fopagBruto": 245813.67, "fopagLiquido": 179104.3}], "total": {"prestadoresBruto": 1198411.6600000001, "prestadoresLiquido": 1178409.57, "fopagBruto": 2701131.6999999997, "fopagLiquido": 1993484.0100000002, "geralBruto": 3899543.36, "geralLiquido": 3171893.58}}, "pisoMes": {"prestadores": 228908.5, "fopag": 101591.02, "geral": 330499.52}}'::jsonb from ins
on conflict (fechamento_id) do nothing;

with ins as (
  insert into public.planilha_geral_fechamentos
    (competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por_nome)
  values (null, 2026, 4, 1, 'historico_importado', '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 4}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}'::jsonb, '{"historico": true, "folhaGeralBruto": 4007973.29, "folhaGeralLiquido": 3284105.02, "pisoGeral": 332128.71}'::jsonb,
          encode(extensions.digest('{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 4}, "semQuantitativoMensal": true, "observacao": "O modelo traz um único quantitativo (883 ativos + 35 afastados = 918, referência abr/mai/2026), não um quantitativo por mês. Nenhum quantitativo mensal foi inventado para jan-abr/2026.", "referenciaModelo": {"ativos": 883, "ativosEfetivos": 489, "ativosPrestadores": 394, "afastados": 35, "totalSecretaria": 918, "medicos": 40, "pmm": 14}}' || '|' || '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 4}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 4, "rotulo": "ABRIL", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 290363.49, "prestadoresLiquido": 316373.11, "fopagBruto": 1396250.58, "fopagLiquido": 1071823.75}, {"setor": "CAPS II", "prestadoresBruto": 29095.16, "prestadoresLiquido": 27640.39, "fopagBruto": 22672.48, "fopagLiquido": 15958.56}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 46975.86, "prestadoresLiquido": 44627.06, "fopagBruto": 73824.69, "fopagLiquido": 55919.72}, {"setor": "HMO", "prestadoresBruto": 481745.86, "prestadoresLiquido": 457658.51, "fopagBruto": 527104.25, "fopagLiquido": 362858.82}, {"setor": "HMSDS", "prestadoresBruto": 135391.81, "prestadoresLiquido": 127450.84, "fopagBruto": 193358.19, "fopagLiquido": 146927.38}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 65141.87, "prestadoresLiquido": 61884.76, "fopagBruto": 52823.49, "fopagLiquido": 32582.23}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 49444.94, "prestadoresLiquido": 46972.68, "fopagBruto": 18518.11, "fopagLiquido": 18120.63}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 46384.76, "prestadoresLiquido": 44065.51, "fopagBruto": 106178.35, "fopagLiquido": 89476.92}, {"setor": "SAMU", "prestadoresBruto": 8423.84, "prestadoresLiquido": 8002.65, "fopagBruto": 77580.72, "fopagLiquido": 53695.69}, {"setor": "TFD", "prestadoresBruto": 32321.9, "prestadoresLiquido": 31268.01, "fopagBruto": 57709.55, "fopagLiquido": 43368.09}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 45702.48, "prestadoresLiquido": 43417.35, "fopagBruto": 250960.91, "fopagLiquido": 184012.36}], "total": {"prestadoresBruto": 1230991.97, "prestadoresLiquido": 1209360.87, "fopagBruto": 2776981.3200000003, "fopagLiquido": 2074744.15, "geralBruto": 4007973.29, "geralLiquido": 3284105.02}}, "pisoMes": {"prestadores": 230640.69, "fopag": 101488.02, "geral": 332128.71}}', 'sha256'), 'hex'),
          'HISTÓRICO IMPORTADO DO MODELO')
  on conflict (ano, mes, versao) do nothing
  returning id
)
insert into public.planilha_geral_fechamento_financeiro (fechamento_id, dados_financeiro)
select id, '{"versaoFormato": 2, "origem": "historico_importado_modelo", "competencia": {"ano": 2026, "mes": 4}, "fonte": "PLANILHA_SERVIDORES_GERAL_REAL_2026__Recuperado.xlsx (abas VALOR FOLHA e PISO)", "observacao": "Histórico importado do modelo, rotulado, sem recálculo. Maio/2026 não importado: parcial/inconsistente no modelo (bruto AB prestadores menor que o líquido, setores FOPAG faltantes). Líquido de prestadores da AB maior que o bruto em jan-abr no modelo: mantido como está, regra a validar pelo Planejamento.", "folhaMes": {"ano": 2026, "mes": 4, "rotulo": "ABRIL", "setores": [{"setor": "ATENÇÃO BÁSICA", "prestadoresBruto": 290363.49, "prestadoresLiquido": 316373.11, "fopagBruto": 1396250.58, "fopagLiquido": 1071823.75}, {"setor": "CAPS II", "prestadoresBruto": 29095.16, "prestadoresLiquido": 27640.39, "fopagBruto": 22672.48, "fopagLiquido": 15958.56}, {"setor": "CENTRO DE ESPECIALIDADES", "prestadoresBruto": 46975.86, "prestadoresLiquido": 44627.06, "fopagBruto": 73824.69, "fopagLiquido": 55919.72}, {"setor": "HMO", "prestadoresBruto": 481745.86, "prestadoresLiquido": 457658.51, "fopagBruto": 527104.25, "fopagLiquido": 362858.82}, {"setor": "HMSDS", "prestadoresBruto": 135391.81, "prestadoresLiquido": 127450.84, "fopagBruto": 193358.19, "fopagLiquido": 146927.38}, {"setor": "LABORATÓRIO HMO", "prestadoresBruto": 65141.87, "prestadoresLiquido": 61884.76, "fopagBruto": 52823.49, "fopagLiquido": 32582.23}, {"setor": "NÚCLEO DE INCLUSÃO", "prestadoresBruto": 49444.94, "prestadoresLiquido": 46972.68, "fopagBruto": 18518.11, "fopagLiquido": 18120.63}, {"setor": "PRÉDIO DA SMS", "prestadoresBruto": 46384.76, "prestadoresLiquido": 44065.51, "fopagBruto": 106178.35, "fopagLiquido": 89476.92}, {"setor": "SAMU", "prestadoresBruto": 8423.84, "prestadoresLiquido": 8002.65, "fopagBruto": 77580.72, "fopagLiquido": 53695.69}, {"setor": "TFD", "prestadoresBruto": 32321.9, "prestadoresLiquido": 31268.01, "fopagBruto": 57709.55, "fopagLiquido": 43368.09}, {"setor": "VIGILÂNCIA", "prestadoresBruto": 45702.48, "prestadoresLiquido": 43417.35, "fopagBruto": 250960.91, "fopagLiquido": 184012.36}], "total": {"prestadoresBruto": 1230991.97, "prestadoresLiquido": 1209360.87, "fopagBruto": 2776981.3200000003, "fopagLiquido": 2074744.15, "geralBruto": 4007973.29, "geralLiquido": 3284105.02}}, "pisoMes": {"prestadores": 230640.69, "fopag": 101488.02, "geral": 332128.71}}'::jsonb from ins
on conflict (fechamento_id) do nothing;

commit;
