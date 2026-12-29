# Fase 43 — Etapa 3: Auditoria de permissões e isolamento de alçadas

**Base de código:** branch `main`, HEAD `02f5c217c4befe72245e517b09333e1b03fe51f0`  
**Data:** 21/12/2026  
**Natureza:** auditoria estática de frontend, server functions, helpers de autorização e migrations SQL versionadas.  
**Limite:** não foi consultado o banco operacional; não foi confirmado quais migrations e permissões estão efetivamente aplicadas na instância de produção, nem foram executadas sessões com contas reais de Master, Gestor ou Diretor.

## 1. Resultado executivo

A aplicação apresenta camadas distintas de controle: autenticação de sessão, filtros de interface, validação de permissões em server functions e políticas RLS. Foram encontrados controles concretos em fluxos sensíveis, especialmente Central de Aprovações, conferência do Piso e Auditoria Gerencial.

Entretanto, a revisão estática identificou pontos de alto risco que impedem ratificar agora o isolamento estrito entre unidades:

1. permissões globais associadas ao perfil `DIRETOR_UNIDADE` podem ser resolvidas por `has_permission_core` sem uma verificação explícita de vínculo à unidade consultada;
2. a política RLS de snapshots financeiros permite leitura global por `relatorio.visualizar` ou `configuracao.editar`, sem predicado de unidade, enquanto a interface consulta snapshots sem condicionar a consulta a `podeAuditar`;
3. o bloqueio de MFA aparece na navegação do frontend, mas o caminho positivo de `requireSupabaseAuth` + `ensurePermission` não apresenta a mesma verificação de AAL antes de aceitar uma permissão;
4. as funções de contexto/unidades na sequência mais recente de migrations não filtram vínculos por `data_fim`; é necessário confirmar se o fim do vínculo é revogação de acesso ou se a rotina operacional soft-deleta o vínculo.

Esses achados são **riscos de implementação/configuração a validar**, não uma afirmação de que houve acesso indevido na produção. A confirmação exige ler a definição efetiva das funções/policies na base e executar testes positivos e negativos com usuários de homologação.

## 2. Arquitetura de autorização observada

| Camada | Implementação | Limite da camada |
|---|---|---|
| Sessão e identidade | `src/routes/_authenticated.tsx` e `requireSupabaseAuth` | O layout valida a sessão do usuário; server functions precisam validar cada operação. |
| Interface | `PermissionGate`, navegação e `usePermissions` | Oculta ou exibe conteúdo, mas não protege uma chamada direta ao backend. |
| Contexto de unidade | `get_my_user_context` + `useUnitScope` | Controla filtros, seletor e escopo solicitado pelo frontend; não substitui RLS. |
| Server functions | `ensurePermission`, `ensureMaster` e validações específicas | São o controle da operação no servidor, desde que usem a permissão e unidade corretas. |
| Banco | RLS, funções `has_permission`, `is_master` e políticas por tabela | É a barreira final para leituras/escritas feitas pelo cliente autenticado. |

### Arquivos centrais conferidos

- `src/routes/_authenticated.tsx`
- `src/integrations/supabase/auth-middleware.ts`
- `src/components/permission-gate.tsx`
- `src/hooks/use-permissions.ts`
- `src/hooks/use-unit-scope.ts`
- `src/lib/authz.server.ts`
- `src/lib/acesso-global.server.ts`

### Comportamento confirmado

- `requireSupabaseAuth` valida o JWT com `supabase.auth.getClaims(token)` e injeta `userId`, claims e cliente Supabase no contexto da server function.
- `PermissionGate` consome as permissões do frontend. Não deve ser usado como única autorização de dados ou de mutação.
- `useUnitScope` deriva as unidades visíveis do contexto do usuário, restringe o seletor a `unidadesPermitidas` e mantém o comportamento global para perfis tratados como globais.
- `ensurePermission` chama a RPC `has_permission` com o código e os parâmetros de unidade/secretaria recebidos. `ensureMaster` chama a RPC `is_master`.
- `assertAcessoGlobal` reconhece Master e os perfis globais definidos no helper, incluindo Gestor. Isso é uma regra de acesso global de leitura para os fluxos que a utilizam; não substitui as permissões específicas dos módulos.

## 3. Matriz estática por perfil

| Perfil | O que a implementação prevê | Resultado desta auditoria |
|---|---|---|
| Master | Acesso global administrativo, sujeito à definição efetiva de Master e aos controles de MFA. | Os gates e helpers globais existem. A regra efetiva de Master e o comportamento de MFA precisam ser conferidos na base. |
| Gestor | Perfil global para os módulos de gestão, com restrições administrativas específicas. | `temAcessoGlobal` e `assertAcessoGlobal` reconhecem Gestor; a seed de permissões concede amplo acesso de gestão. Confirmar o conjunto atual de unidades/permissões no banco. |
| Diretor de Unidade | Interface limitada às unidades presentes no contexto e operações concedidas pelo perfil. | `useUnitScope` limita a interface, mas a combinação de permissões globais do perfil e `has_permission_core` precisa de teste RLS direto entre unidade vinculada e não vinculada. |
| Auditor | Acesso à trilha de auditoria via `auditoria.visualizar`; exportação separada via `auditoria.exportar`. | Gate de interface e policy de `audit_log` foram localizados. Escopo da leitura dos snapshots financeiros é diferente e está descrito abaixo. |

## 4. Achados que exigem validação de segurança

### 4.1. Alto risco — permissão global do perfil pode não respeitar a unidade informada

**Arquivos SQL**
- `supabase/migrations/20260710152128_da3ad1f4-3b58-47e2-8351-bea675c1bc85.sql`
- `supabase/migrations/20260710191114_f181e8dd-8851-45c2-b64a-be358f4983d3.sql`
- `supabase/migrations/20260825180944_693a1f17-235f-45a4-85bc-1c9ac29f5f99.sql`
- `supabase/migrations/20260820202804_586433c5-f41b-4795-96e5-b09656481b4f.sql`

**Cadeia observada**
1. As seeds versionadas concedem ao perfil `DIRETOR_UNIDADE` permissões gerais como `frequencia.visualizar`, `frequencia.editar`, `profissional.visualizar`, `relatorio.visualizar` e permissões de documentos.
2. A versão de `has_permission_core` consulta primeiro um override em `perfil_permissoes_unidade`, mas, se não encontra override, faz fallback para `perfil_permissoes` usando apenas `perfil_id` e `permissao_id`.
3. Esse fallback geral não verifica se o usuário possui vínculo com o `_unidade_id` recebido.
4. Policies versionadas de `profissionais`, `frequencias` e `frequencia_profissional` chamam `has_permission` com a unidade do registro.

**Risco:** se as permissões globais sem revogação existirem no banco operacional, a consulta RLS por unidade poderá receber `true` para uma unidade não vinculada ao Diretor. O filtro de `useUnitScope` reduz o que a interface solicita, mas não corrige uma autorização permissiva no banco para chamadas diretas.

**Não confirmado:** não foram consultados os registros atuais de `perfil_permissoes`, `perfil_permissoes_unidade` e `usuario_permissoes`; portanto, não se afirma que a exposição esteja ocorrendo em produção.

**Teste obrigatório**
- Com conta Diretor de homologação vinculada à Unidade A, consultar um registro permitido da Unidade A e confirmar sucesso.
- Repetir a mesma consulta diretamente pela API autenticada para um registro conhecido da Unidade B, sem vínculo do usuário, e confirmar negação/zero linhas por RLS.
- Repetir para profissionais, folhas e linhas de frequência; testar leitura e escrita separadamente.
- Conferir concessões e revogações globais e por unidade que explicam o resultado.

### 4.2. Alto risco — snapshots financeiros possuem policy de leitura global

**Arquivos**
- `supabase/migrations/20261020180715_6a39f3d7-bf2a-4c5c-ab8e-bd630677bb67.sql`
- `src/components/configuracoes/financeiro-historico.tsx`
- `src/routes/_authenticated/configuracao.index.tsx`

A policy versionada `ffs_select` permite SELECT quando o usuário é Master **ou** possui `relatorio.visualizar` **ou** `configuracao.editar`. A policy não contém filtro por `unidade_id`.

Na interface:
- a consulta `snapshots` de `FinanceiroHistorico` não usa `enabled: podeAuditar`;
- a consulta de `audit_log` é condicionada a `podeAuditar`;
- a rota passa `podeAuditarFinanceiro = Master || auditoria.visualizar` para a seção;
- a seed do Diretor concede `relatorio.visualizar` como permissão geral de perfil.

**Risco:** conforme as permissões efetivas existentes, um perfil que pode visualizar relatórios poderá consultar snapshots de várias unidades, inclusive dados salariais congelados, sem que a policy aplique o escopo da unidade. Isso é diferente do controle utilizado na trilha `audit_log`.

**Teste obrigatório**
- Definir formalmente quem pode ler snapshots: Master, Auditor, Gestor e/ou Diretor.
- Para cada perfil, testar leitura de snapshot da própria unidade e de outra unidade por chamada autenticada direta.
- Conferir separadamente a aba Histórico, o JSON detalhado, salários congelados e a trilha `audit_log`.
- Não alterar a policy antes de a Secretaria confirmar a alçada pretendida.

### 4.3. Alto risco — MFA é aplicado no layout, mas não aparece no caminho positivo da autorização de server function

**Arquivos**
- `src/routes/_authenticated.tsx`
- `src/integrations/supabase/auth-middleware.ts`
- `src/lib/authz.server.ts`
- `supabase/migrations/20260819200423_070076f5-0aef-4de7-b579-04c4e954bea8.sql`
- `supabase/migrations/20260825180944_693a1f17-235f-45a4-85bc-1c9ac29f5f99.sql`

O guard do layout consulta `getAuthenticatorAssuranceLevel()` e bloqueia a navegação quando o perfil exige AAL2, mas a sessão está em AAL1. Já `requireSupabaseAuth` valida `getClaims(token)`, sem verificar AAL explicitamente.

Em `ensurePermission`, a checagem `mfaPendente` é executada quando `has_permission` retorna falso; se a RPC retorna verdadeiro, a função termina sem essa verificação. A versão de `has_permission_core` encontrada não contém o gate MFA antes de retornar uma permissão concedida ou Master.

**Risco:** o bloqueio do layout pode não proteger uma chamada direta a server function feita com JWT ainda válido em AAL1, se a conta possuir a permissão ou for resolvida como Master.

**Teste obrigatório**
- Usar usuário de homologação que exige AAL2.
- Com sessão AAL1, chamar diretamente uma server function protegida por `ensurePermission` e outra protegida por Master, sem passar pela navegação da aplicação.
- Confirmar que ambas são negadas até AAL2.
- Repetir após autenticação MFA concluída e confirmar sucesso permitido.

### 4.4. Médio/alto risco — fim do vínculo de unidade não aparece nas funções de escopo mais recentes

**Arquivos**
- `supabase/migrations/20260819214722_ad3d61c6-17ff-4ae4-a984-a07705c78d55.sql`
- `supabase/migrations/20260819221000_fix_director_scope_final.sql`
- `src/hooks/use-unit-scope.ts`

Na sequência mais recente de migrations localizada:
- `get_my_user_context()` deriva `unidades` de `usuario_unidades` filtrando `deleted_at IS NULL`;
- `get_minhas_unidades_ids()` também filtra `deleted_at IS NULL`;
- nenhuma dessas duas definições aplica `data_fim` no SELECT.

Uma migration anterior continha corte de `data_fim`, mas a definição de contexto foi posteriormente substituída por uma versão que chama `public.is_master` e agrega os vínculos sem esse filtro.

**Risco:** caso `data_fim` seja o mecanismo institucional para expirar um vínculo e a rotina não o marque como removido, a unidade pode continuar presente no contexto e em policies que usam `get_minhas_unidades_ids()`.

**Teste obrigatório**
- Confirmar com RH/Administração se `data_fim` deve revogar acesso automaticamente.
- Testar um vínculo expirado que permaneça com `deleted_at IS NULL` e conferir contexto, seletor e RLS.
- Verificar se existe rotina operacional que marca o vínculo como removido ao vencer. Não presumir que exista.

### 4.5. Divergência histórica — critério para identificar Master

A migration `20260812000000_fix_get_my_user_context_rbac.sql` descreveu e implementou, naquele ponto, regra `acesso_todas_unidades AND acesso_todas_secretarias` com gate de MFA. Entretanto, migrations posteriores substituíram o contexto para chamar `public.is_master()`; a definição posterior de `is_master` em `20260825180944` considera `acesso_todas_unidades OR acesso_todas_secretarias` ou códigos administrativos de perfil. `is_master_db` foi definido como wrapper para `is_master`.

**Risco:** a regra efetiva atual pode conferir status global a uma conta com apenas uma das duas flags. Isso pode ser intencional, mas diverge da regra AND/MFA descrita na migration corretiva anterior.

**Teste obrigatório:** consultar a definição efetiva instalada de `is_master`, `is_master_db`, `is_master_core`, `get_my_user_context` e `has_permission_core`; validar com contas de teste que tenham as combinações de flags e MFA correspondentes. Não alterar o critério sem decisão expressa da Secretaria.

## 5. Rotas e operações — proteção encontrada no código

| Fluxo/rota | Controle localizado | Observação |
|---|---|---|
| `/aprovacoes` | Gate/guard de `frequencia.aprovar`; server function de status usa `ensurePermission`. | Decisão em lote também reconsulta folhas e valida o grupo. Confirmar perfis reais e alçada por unidade. |
| `/piso-enfermagem/conferencia` | `PermissionGate(piso.importar)`; server functions usam `ensurePermission` para leitura e gravação. | A autorização final das chamadas de backend precisa considerar o achado de MFA e o escopo efetivo das consultas. |
| `/relatorios-gerenciais/auditoria` | `PermissionGate(auditoria.visualizar)`; exportação também exige `auditoria.exportar`; RLS de `audit_log` usa Master ou `auditoria.visualizar`. | Gate e policy estão alinhados para a trilha audit_log. |
| `/gestao-rh` | Rota autenticada, usa `useUnitScope` e filtros do `useAnalytics`. | Não foi localizado gate de rota dedicado no componente; testar URL direta e confirmar se a política institucional permite o dashboard a todo usuário autenticado com dados limitados por RLS. |
| `/relatorios-gerenciais` | Contexto usa `useUnitScope`; páginas de dados aplicam unidade solicitada e contexto permitido. | O layout/tabs não substitui permissão no backend. Testar URL direta, exportação e consultas para unidade não vinculada. |
| `/pendencias` | Server functions autenticadas; operações de mutação usam `ensurePermission`; leitura depende da policy RLS da tabela. | Testar leitura, download de anexos e mutações com Diretor, Gestor e usuário sem permissão. |
| Anexos de frequência | `listarAnexosLinha` usa autenticação e a policy RLS da tabela `documentos`; a policy permite Master, autor ou `documento.visualizar` no escopo do documento. | Como a permissão de perfil pode ser global, testar anexos de unidade não vinculada por chamada direta. |

## 6. Cobertura automatizada existente e lacunas

O arquivo `supabase/tests/security_regression.sql` tem um smoke test SQL não destrutivo que recebe IDs configurados de um Master e de um usuário comum. Ele cobre guards de funções como `is_master`, `has_permission`, `user_has_unit` e `user_has_secretaria`, além de leitura de contexto e policies de `usuarios`/`usuario_permissoes`.

Na versão inspecionada, esse script **não** testa uma conta `DIRETOR_UNIDADE`, leitura cruzada entre Unidade A e Unidade B, vínculo expirado, snapshots financeiros, nem chamada server-side com AAL1/AAL2. Os testes de frontend de `usePermissions` verificam o carregamento das permissões, mas não substituem testes RLS com perfis reais.

## 7. Roteiro obrigatório para fechar a Etapa 3

1. **Definições efetivas:** obter por leitura no banco as definições instaladas das funções `is_master`, `is_master_db`, `get_my_user_context`, `get_minhas_unidades_ids`, `has_permission` e `has_permission_core), além das policies RLS efetivas.
2. **Permissões do Diretor:** listar permissões de perfil, overrides por unidade, concessões individuais e revogações para uma conta de homologação; não usar dados pessoais no relatório.
3. **Teste de unidade:** como Diretor vinculado à Unidade A, verificar sucesso na Unidade A e negação na Unidade B para profissionais, frequências, anexos, relatórios e snapshots.
4. **Teste Master/Gestor:** validar escopo global esperado, sem presumir que Gestor tenha as mesmas ações administrativas reservadas ao Master.
5. **Teste de MFA:** para conta que exige AAL2, confirmar que chamadas diretas de server functions falham em AAL1 e funcionam em AAL2.
6. **Teste de expiração:** validar efeito de `data_fim` e da remoção lógica de vínculo.
7. **Teste de histórico financeiro:** confirmar expressamente quem deve ler snapshots e se a leitura deve ser limitada por unidade.

## 8. Preservação e estado

- Nenhum arquivo da aplicação foi alterado nesta auditoria.
- Em 21/12/2026 foi executada uma auditoria de metadados somente de leitura na instância Supabase ativa (`aybbfciidtdbhieordqw`): definições de funções, policies RLS, grants, contagens agregadas e metadados de MFA. Não foram consultados nomes, e-mails, CPFs, registros individuais de frequência ou conteúdo salarial.
- Nenhuma migration, tabela, coluna, policy RLS, trigger, RPC, permissão ou vínculo foi alterado.
- Os achados 4.1 a 4.5 foram confirmados em parte pela leitura dos metadados efetivos da instância; permanecem abertos para correção autorizada e teste autenticado direto.
- **Estado da Etapa 3:** auditoria estática e leitura de metadados de produção concluídas; foram identificados riscos críticos de RLS e MFA. A matriz de alçadas e isolamento **não está homologada**.


## 9. Verificação somente de leitura na instância Supabase (21/12/2026)

**Projeto consultado:** `aybbfciidtdbhieordqw` — estado `ACTIVE_HEALTHY`, PostgreSQL 17.6.1.  
**Última migration listada pela instância:** `20261218120428` — `perf_profissionais_rls_initplan_indices`.  
**Método:** leitura de catálogos PostgreSQL (`pg_proc`, `pg_policies`, `pg_class`, `pg_trigger`), permissões efetivas calculadas por `has_permission` e contagens agregadas. Nenhum comando DDL/DML foi executado.

### 9.1. Crítico — mutação universal de vínculos de unidade

A policy efetivamente instalada em `public.usuario_unidades` inclui:

- `Permitir mutacao de usuario_unidades para administradores`: comando `ALL`, role `authenticated`, `USING (true)`, `WITH CHECK (true)`, permissiva;
- `Permitir leitura universal de usuario_unidades para autenticado`: comando `SELECT`, role `authenticated`, `USING (true)`, permissiva.

O papel `authenticated` possui privilégios de SELECT, INSERT, UPDATE e DELETE nessa tabela. Como essas policies são permissivas e não há policy restritiva adicional na tabela, o predicado `true` libera as operações RLS para qualquer sessão autenticada.

**Impacto possível:** um usuário autenticado pode alterar diretamente vínculos de unidade de qualquer conta, fora do fluxo administrativo previsto. Isso pode conceder ou remover escopo de acesso. A trigger `audit_usuario_unidades` registra a alteração, e `tr_sync_units_on_usuario_unidades` sincroniza metadados do Auth; nenhuma dessas triggers funciona como bloqueio de autorização. As triggers de assinatura apenas desativam assinaturas pessoais em perda/expiração do vínculo.

### 9.2. Crítico — inserção universal de metadados de documentos

A policy efetiva `documentos_insert` contém o predicado:

`is_master(auth.uid()) OR created_by = auth.uid() OR has_permission(...) OR true`

Logo, a condição de inserção é sempre verdadeira para o papel `authenticated`. A instância concede INSERT na tabela `documentos` e mantém RLS habilitado; a policy permissiva `documentos_insert_v2` não neutraliza a primeira policy.

**Impacto confirmado pela configuração:** qualquer usuário autenticado passa pela autorização RLS de INSERT para criar linhas de metadados na tabela de documentos, independentemente da unidade ou da permissão `documento.upload`. Isso não prova, por si só, que a pessoa consiga gravar um arquivo físico no armazenamento externo; o controle de storage/assinatura de URL é uma camada separada e não foi testado nesta consulta.

### 9.3. Crítico — permissões do Diretor autorizam consultas fora dos vínculos

A instância contém 10 usuários ativos não Master com perfil `DIRETOR_UNIDADE`, sem flags globais de todas as unidades ou secretarias. As permissões efetivas de perfil incluem `frequencia.visualizar`, `profissional.visualizar`, `documento.visualizar`, `relatorio.visualizar` e `auditoria.visualizar`.

Foi avaliada a função efetivamente instalada `has_permission(user_id, codigo, unidade_id, NULL)` para cada Diretor ativo e cada unidade ativa não vinculada ao respectivo usuário:

| Verificação | Resultado |
|---|---:|
| Diretores ativos não Master | 10 |
| Pares Diretor/unidade vinculados | 17 |
| Pares Diretor/unidade não vinculados | 113 |
| Pares não vinculados com `frequencia.visualizar` retornando true | 113 |
| Pares não vinculados com `profissional.visualizar` retornando true | 113 |
| Pares não vinculados com `documento.visualizar` retornando true | 113 |

**Conclusão:** a função de autorização efetiva concede a permissão do perfil Diretor para unidades não vinculadas, pois faz fallback para `perfil_permissoes` sem exigir vínculo ao `_unidade_id`. As policies efetivas de profissionais, frequências, linhas de frequência e documentos chamam essa função com a unidade do registro. Portanto, a expressão de autorização dessas policies também passa para os 113 pares não vinculados.

**Simulação RLS como role `authenticated` (21/12/2026):** foi selecionada uma conta Diretor ativa não Master e uma unidade sem vínculo. Dentro de uma transação revertida com `ROLLBACK`, foi aplicado `SET LOCAL ROLE authenticated` e um contexto `request.jwt.claims` de teste (sub, e-mail, role authenticated e AAL2). Nenhuma tabela recebeu INSERT/UPDATE/DELETE. A execução direta das policies retornou:

| Consulta na unidade não vinculada | Linhas visíveis |
|---|---:|
| Profissionais | 86 |
| Documentos | 38 |
| Frequências de efetivos | 10 |
| Linhas de frequência | 148 |
| Frequências de contratados | 0 |

Na mesma simulação autenticada, a consulta retornou 30 vínculos de outros usuários. Em outra consulta de leitura com o mesmo perfil de teste, foram visíveis 1.140 snapshots financeiros e 49.866 linhas de `audit_log`. A permissão de profissionais para a unidade não vinculada retornou `true`.

**Interpretação:** o teste confirmou a quebra de isolamento para profissionais, documentos, frequências de efetivos, linhas, snapshots, auditoria e leitura de vínculos. A policy específica de contratados, que usa `get_minhas_unidades_ids()`, retornou zero linhas para essa unidade não vinculada. A simulação usa role e claims injetados em SQL, não um JWT assinado emitido pelo fluxo de login; o teste PostgREST end-to-end ainda é recomendado, mas não é necessário para demonstrar que as policies e funções atuais autorizam a leitura nessa simulação autenticada.

### 9.4. Crítico — snapshots financeiros sem isolamento por unidade

A policy RLS efetiva `ffs_select` autoriza SELECT por:

`is_master(auth.uid()) OR has_permission(auth.uid(), 'relatorio.visualizar', NULL, NULL) OR has_permission(auth.uid(), 'configuracao.editar', NULL, NULL)`

Não existe predicado de unidade. A instância contém:

| Indicador | Contagem |
|---|---:|
| Snapshots totais | 1.140 |
| Snapshots ativos | 794 |
| Snapshots históricos inativos | 346 |
| Unidades com snapshots | 13 |
| Diretores ativos autorizados pela condição global `relatorio.visualizar` | 10 |
| Masters ativos autorizados pela policy | 4 |

O perfil Diretor tem `relatorio.visualizar` como permissão geral. A policy, portanto, concede a cada Diretor ativo autorização de SELECT sem restringir os registros por unidade. Os snapshots incluem dados financeiros congelados e exigem definição formal de alçada antes de qualquer correção.

### 9.5. Alto risco — trilha de auditoria também é global para Diretores

A policy efetiva `audit_log_select` permite SELECT a Master ou a quem possui `auditoria.visualizar`, sem predicado de unidade. A consulta agregada confirmou que as 10 contas ativas de Diretor têm essa permissão.

É necessário decidir se Diretor deve consultar a trilha integral da Secretaria ou somente eventos das unidades às quais está vinculado. Até essa decisão, não se pode declarar isolamento da auditoria por unidade.

### 9.6. Crítico — Master não está sujeito a MFA na configuração efetiva

A definição instalada de `is_master` retorna true para usuário ativo e não removido quando qualquer uma destas condições é verdadeira:

- `acesso_todas_unidades = true`;
- `acesso_todas_secretarias = true`;
- código de perfil em `MASTER`, `ADMINISTRADOR_MASTER`, `ADMIN_SMS`, `ADMIN_MASTER`, `SUPERMASTER`.

A função não verifica AAL/MFA. `is_master_db` e `is_master_core` apenas chamam `is_master`. A função `has_permission_core` consulta `is_master_db` e retorna true antes da verificação de permissão individual.

A função `mfa_exigido_nao_atendido_core` efetivamente instalada também exige a existência de fator MFA verificado para retornar pendência. A contagem atual encontrou:

| Indicador | Contagem |
|---|---:|
| Contas Master ativas | 4 |
| Contas Master com fator MFA verificado | 0 |
| Contas Master sem fator MFA verificado | 4 |
| Perfil Master com `admin_2fa_required = true` | 0 |

O `get_my_user_context` instalado também não inclui `perfil_admin_2fa_required` em seu JSON. O guard frontend considera essa propriedade ou `perfil_codigo === 'ADMIN_SMS'`; o código de perfil `MASTER` não aciona esse segundo critério.

**Conclusão:** a configuração efetiva não exige MFA para as quatro contas Master ativas. Como o bypass `is_master` não considera AAL e não há fatores verificados nessas contas, não existe evidência de bloqueio MFA efetivo para essas contas na cadeia examinada.

### 9.7. Vínculos expirados — regra sem corte temporal, mas sem ocorrência atual

A definição efetiva de `get_minhas_unidades_ids()`:
- lê o e-mail de `request.jwt.claims`;
- resolve o usuário em `public.usuarios` pelo e-mail;
- retorna unidades em que `usuario_id = auth.uid()` ou corresponde ao ID resolvido pelo e-mail;
- filtra `deleted_at IS NULL`, mas não filtra `data_fim`.

A função efetiva de `get_my_user_context` usa essa função para obter as unidades e também não aplica filtro `data_fim` diretamente.

A contagem atual encontrou 31 vínculos não removidos e 0 vínculos com `data_fim` anterior à data de consulta. Portanto, não foi identificado um vínculo expirado ativo na base no momento da leitura. A ausência de corte temporal continua sendo um risco futuro se um vínculo vencer sem ser marcado como removido.

### 9.8. Conclusão operacional e decisão de segurança

A instância efetiva possui problemas de autorização que impedem homologar a Etapa 3. Prioridade de correção recomendada:

1. retirar a autorização universal de leitura/mutação de `usuario_unidades` e aplicar escopo administrativo específico;
2. retirar a condição universal da policy de INSERT de `documentos`;
3. fazer com que permissões do perfil Diretor só autorizem a unidade consultada quando houver vínculo válido ou concessão/override expressamente autorizado;
4. definir e implementar o escopo de leitura por unidade para snapshots financeiros e trilha de auditoria;
5. definir e aplicar MFA obrigatório a todas as contas Master, com bloqueio na autorização server-side, não só no layout;
6. alinhar `get_minhas_unidades_ids` e `get_my_user_context` com a regra temporal de expiração de vínculo e revisar o fallback por e-mail.

**Nenhuma dessas correções foi aplicada nesta etapa.** A remoção de policies, modificação de funções, revogação de grants, alteração de concessões e ativação de MFA podem bloquear fluxos administrativos e devem ser feitas após plano de correção aprovado, com testes de regressão e janela de homologação.

