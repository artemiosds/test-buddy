# Fase 43 — Etapa 2: Auditoria de integridade dos fluxos ponta a ponta

**Base auditada:** branch `main`, HEAD `e22323c21b82e8141991992ea7be6171ef4e0044`  
**Data:** 21/12/2026  
**Natureza desta evidência:** auditoria estática do código e dos testes existentes. Não representa execução operacional autenticada nem consulta quantitativa à base de produção.

## Resultado executivo

O código existente contém os principais elos da jornada: lançamento de frequência, autosave e contingência, envio com validação de prazo, tramitação/aprovação, snapshots financeiros, retificação, projeção financeira, Wizard do Piso e painéis/relatórios de RH.

A conferência de código foi concluída. A validação ponta a ponta em sessão real permanece pendente. Os testes unitários e de componente existentes comprovam regras isoladas e comportamentos simulados; não substituem o percurso integrado com perfis autorizados e registros reais ou de homologação.

## 1. Lançamento — Efetivos e Contratados

**Arquivos principais**
- `src/components/frequencias/frequencias-efetivos-page.tsx`
- `src/components/frequencias/frequencias-contratados-page.tsx`
- `src/hooks/use-autosave-folha.ts`
- `src/hooks/use-folha-contingencia.ts`
- `src/lib/frequencias-efetivos.functions.ts`
- `src/lib/frequencias-contratados.functions.ts`

**Confirmado no código**
- Efetivos e Contratados usam o hook compartilhado `useAutosaveFolha`, com debounce configurado em 300 ms, fila serial, confirmação do servidor e `flush()` para aguardar persistência.
- A contingência é local no navegador e sua chave considera usuário, tipo de folha, competência, unidade e setores. A restauração é explícita; não sobrescreve automaticamente os dados carregados.
- O hook de contingência recebe `ready` e função `editavel`, para liberar restauração/reconciliação após a consulta e respeitar a editabilidade atual.
- As funções de envio exigem a permissão de envio, verificam a política de prazo, validam o setor/unidade quando aplicável e limitam retificação às folhas efetivamente devolvidas no escopo/competência/setor correspondente.
- Competências encerradas ou arquivadas permanecem bloqueadas para edição.

**Testes existentes relacionados**
- `src/hooks/use-folha-contingencia.test.tsx`
- `src/lib/prazo-envio.test.ts`
- `src/lib/frequencia-retificacao.test.ts`

**Ainda depende de operação**
- Confirmar com usuário autorizado o lançamento, persistência após sair/voltar, comportamento sem conexão, restauração deliberada, envio e reenvio com registros de homologação.
- Não usar uma folha oficial em fechamento para simular falhas ou alterações de teste.

## 2. Tramitação — Central de Aprovações

**Arquivos principais**
- `src/routes/_authenticated/aprovacoes.tsx`
- `src/components/aprovacoes/ResumoPreAprovacao.tsx`
- `src/lib/resumo-pre-aprovacao.ts`
- `src/lib/frequencias.functions.ts`
- `src/lib/aprovacao-conjunto.ts`

**Confirmado no código**
- A pré-conferência é somente leitura e bloqueia a confirmação enquanto a consulta não terminar, durante erro/atualização, ou quando não há linhas embora a folha informe profissionais.
- A decisão em lote rejeita IDs duplicados, reconsulta as folhas físicas relacionadas e valida conjunto homogêneo por unidade, competência, tipo e status, sem permitir omissão de folhas ativas do mesmo grupo.
- A aprovação é bloqueada enquanto existirem pendências abertas ou respondidas, inclusive nas linhas.
- A transição de status é registrada pelo fluxo de tramitação e aciona os mecanismos de snapshot existentes no banco.

**Testes existentes relacionados**
- `src/lib/resumo-pre-aprovacao.test.ts`
- `src/lib/aprovacao-conjunto.test.ts`

**Ainda depende de operação**
- Executar um ciclo controlado de envio, análise, aprovação e devolução com perfil autorizado.
- Conferir histórico/eventos, contagem da pré-conferência e resultado final da decisão em lote, sem aprovar folha oficial por motivo de teste.

## 3. Pendências, prazo original e retificação

**Arquivos principais**
- `src/routes/_authenticated/frequencias.tsx`
- `src/components/frequencias/RetificacoesOverview.tsx`
- `src/routes/_authenticated/pendencias.tsx`
- `src/lib/prazo-envio.ts`
- `src/lib/prazo-envio-etapas.ts`

**Correção de rota para o roteiro integrado**
- A visão de folhas devolvidas/com apontamentos, com o resumo “aguardando reenvio”, está no workspace **`/frequencias`**, no componente `RetificacoesOverview`.
- Esse componente apresenta explicitamente a contagem do **prazo original de envio** e informa que folhas devolvidas continuam liberadas para correção e reenvio mesmo após esse prazo.
- A rota **`/pendencias`** é a central de pendências operacionais; quando o perfil tem `frequencia.aprovar`, oferece um atalho para **`/aprovacoes`** com filtro `status=com_pendencias`. Portanto, ela não deve ser descrita como a listagem principal das folhas de frequência devolvidas.

**Confirmado no código**
- Para Diretor de Unidade, após o prazo original, `politicaPrazoEnvio` retorna o modo de retificação; as funções de envio ainda exigem encontrar uma folha real em status de retificação para a unidade e setor correspondentes.
- Os status considerados para retificação incluem `devolvida`, `com_pendencias` e `rejeitada`.
- O bypass não transforma uma folha comum/rascunho em retificação e não remove o bloqueio de competência encerrada/arquivada.

**Testes existentes relacionados**
- `src/lib/prazo-envio.test.ts`
- `src/lib/frequencia-retificacao.test.ts`

**Ainda depende de operação**
- Conferir com Diretor autorizado uma devolução real/de homologação após o prazo original, a edição do setor correto e o reenvio; confirmar que folhas irmãs não devolvidas não são abertas indevidamente.

## 4. Conferência financeira e Piso da Enfermagem

**Arquivos principais**
- `src/hooks/use-folha-financeira.ts`
- `src/components/relatorios/projecao-financeira-panel.tsx`
- `src/components/configuracoes/financeiro-historico.tsx`
- `src/routes/_authenticated/piso-enfermagem.conferencia.tsx`
- `src/components/piso/piso-conferencia-wizard.tsx`

**Confirmado no código**
- Os triggers `trg_ff_snapshot_efetivos` e `trg_ff_snapshot_contratados` registram parâmetros e dados salariais na transição para `aprovada`; a reaprovação preserva a versão anterior como inativa.
- A projeção financeira busca snapshots ativos. Quando o snapshot e os dados salariais do profissional existem, usa os parâmetros/salário/cargo/carga congelados; a ausência de snapshot ou de dados congelados aciona fallback para os dados atuais. Por isso, a validação real deve selecionar folhas que tenham snapshot e confirmar o indicador de histórico.
- O Wizard do Piso tem três etapas: Arquivos e competência, Diagnóstico e Homologação. A rota exige `piso.importar`; bloqueios impedem a exportação oficial e há confirmação explícita do operador.
- `src/lib/folha-financeira-snapshot.test.ts` cobre a conversão de parâmetros históricos e a preservação do salário do cargo no cálculo puro; `src/components/piso/piso-conferencia-wizard.test.tsx` cobre o fluxo de três etapas e a confirmação/exportação.

**Ainda depende de operação**
- Conferir snapshot existente em folha aprovada de homologação e comparar a projeção antes/depois de mudanças controladas em ambiente de teste. Não alterar tarifas municipais nem reaprovar folhas oficiais apenas para produzir evidência.
- Executar o Wizard com documentos de teste da mesma competência e conferir bloqueios, avisos, confirmação e arquivo exportado.

## 5. Painéis de RH e Relatórios Gerenciais

**Arquivos principais**
- `src/lib/situacao-funcional.ts`
- `src/lib/kpis-forca-trabalho.ts`
- `src/hooks/use-analytics.ts`
- `src/routes/_authenticated/gestao-rh.tsx`
- `src/hooks/use-relatorios-gerenciais-contexto.ts`
- `src/hooks/use-gerencial.ts`

**Confirmado no código**
- A definição institucional de Ativos inclui `ativo`, `ferias` e `licenca_premio`; Disponível para escala inclui somente `ativo`.
- As consultas de KPI usam contagens exatas e respeitam os filtros cadastrais e o escopo de unidade permitido; o Dashboard RH mapeia o contrato central de indicadores, em vez de recalcular a regra.
- A competência do Dashboard separa a referência de frequência dos indicadores cadastrais atuais. Os relatórios gerenciais também preservam contexto de unidade e validam a seleção com `useUnitScope`.

**Atenção aos valores 884/814**
- Os valores 884 e 814 aparecem como valores de exemplo em `src/lib/workforce-dashboard.test.ts`. Isso não comprova que sejam os totais atuais da base.
- Para confirmar os números operacionais, é necessário obter os totais na base/ambiente autorizado, na mesma data, com o mesmo escopo de unidade e os mesmos filtros. A auditoria de código não acessou nem consultou registros de produção.

**Testes existentes relacionados**
- `src/lib/kpis-forca-trabalho.test.ts`
- `src/lib/workforce-dashboard.test.ts`
- `src/hooks/use-analytics.test.tsx`

## 6. Matriz de conclusão da Etapa 2

| Verificação | Auditoria de código | Operação real |
|---|---|---|
| Lançamento, autosave e contingência | Mecanismos e testes localizados | Pendente |
| Envio e retificação após prazo original | Validações server-side localizadas | Pendente |
| Pré-conferência e aprovação em lote | Guardas e revalidação do conjunto localizadas | Pendente |
| Snapshot e projeção histórica | Triggers, leitura do snapshot e teste puro localizados | Pendente |
| Pendências e retificações | Rota e rótulo do prazo original conferidos | Pendente |
| Wizard do Piso | Gate e três etapas localizados; teste de componente existente | Pendente com arquivos de teste |
| Indicadores RH e relatórios | Fórmulas, filtros e contexto de unidade localizados | Pendente com totais reais |

**Estado da Etapa 2:** mapeamento técnico do fluxo concluído nesta revisão. A Etapa 2 não está operacionalmente homologada; ainda faltam sessão autenticada, registros controlados de homologação e conferência quantitativa real.

## 7. Limites e preservação

- Nenhum arquivo de aplicação foi alterado nesta auditoria.
- Nenhuma consulta ou alteração foi executada na base operacional.
- Nenhuma migration, tabela, coluna, política RLS, trigger, RPC, permissão ou motor de cálculo foi modificada.
- A questão de alçada de leitura dos snapshots identificada na Etapa 1 permanece para a Etapa 3: a política RLS existente de snapshots contempla Master, `relatorio.visualizar` e `configuracao.editar`, enquanto a trilha de `audit_log` na interface é condicionada por Master ou `auditoria.visualizar`. A intenção dessa distinção deve ser confirmada antes de qualquer proposta de mudança.
