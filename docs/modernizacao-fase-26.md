# Modernização — Fase 26: Central de Aprovações

Repositório: `artemiosds/gestaosaude-sms` · branch `main`.

## Objetivo

Modernizar a ergonomia operacional e reduzir a concentração de código da Central de Aprovações, preservando as regras de negócio, o escopo de autorização e os mecanismos existentes de gravação.

## Modularização

- Extraído `TrilhaDialog` para `src/components/aprovacoes/TrilhaDialog.tsx`. A consulta dos históricos atual e legado, ordenação temporal, autores, perfis, status e justificativas foram mantidos.
- Extraído `LinhasAnaliseDialog` para `src/components/aprovacoes/LinhasAnaliseDialog.tsx`. Foram preservados ERP Grid, navegação de revisão, fila de autosave confirmada, badges de salvamento, edição de células, versionamento, consultas de linhas, conferência de anexos e ações por linha.
- A rota `src/routes/_authenticated/aprovacoes.tsx` permanece responsável pela guarda de acesso, search params da URL, seleção de competência, estado da tela, consultas agregadoras, coordenação da fila de revisão e disparo das mutações.
- O arquivo da rota foi reduzido pela extração dos dois diálogos, sem reescrever suas implementações internas.

## Ergonomia e visual

- Painel de filtros identifica a quantidade de filtros ativos e exibe registros filtrados em relação ao total da competência.
- Busca textual considera unidade, setor, vínculo e nomes de profissionais associados às folhas da competência selecionada, limitada aos IDs/unidades já disponíveis no escopo autorizado. A consulta nominal é paginada, somente leitura e iniciada a partir de dois caracteres. Nas folhas consolidadas, a pesquisa por setor considera também os setores de origem que compõem o grupo.
- A ação de limpar filtros restaura busca, unidade, vínculo, status e datas sem remover a competência selecionada da URL.
- Resumo da competência destaca total de folhas, folhas efetivamente em análise, aprovadas, devolvidas/com pendências e rascunhos, mantendo o filtro de enviados separado do indicador de em análise.
- A ação secundária foi nomeada explicitamente como **Analisar linhas**, mantendo o mesmo handler e condição de permissão.
- A tabela possui rolagem horizontal/vertical acessível por teclado; a visão agrupada evita overflow de ações e adapta os blocos a telas estreitas.

## Preservação de segurança e negócio

Não foram alteradas:

- Matriz de permissões, guarda `frequencia.aprovar` ou capacidades de Master, Gestor e Diretor.
- RPC `reabrir_folha_aprovada` ou server functions `alterarStatusFrequencia` e `alterarStatusFrequenciasConjunto`.
- Regras de aprovação, análise, devolução, rejeição, reabertura, retificação ou consolidação de folhas.
- Consultas/mutações existentes de decisão e salvamento das linhas; autosave, fila serial e confirmação do servidor permanecem no diálogo extraído.
- Banco, schema, dados, migrations, RLS, triggers, snapshots financeiros ou trilhas de auditoria.

A busca por profissional é somente leitura, restringida por RLS e pelos IDs de folhas, competências e unidades obtidos pela consulta principal; não grava dados nem amplia permissões.

## Validação e homologação final

A validação final foi executada no ambiente operacional do projeto Lovable, sincronizado com o mesmo commit da branch `main`: `d5a54454264f520c3fe50b7f5546fe5724a688da`.

| Verificação | Resultado registrado | Situação |
|---|---:|---|
| Testes da Central de Aprovações — `FiltrosAprovacoes.test.tsx` (2) e `AcoesFrequencia.test.tsx` (9) | 11/11 aprovados | **Aprovado** |
| Suíte geral Vitest | 513 testes aprovados | **Aprovado** |
| TypeScript / compilação | Zero erros reportados | **Aprovado** |
| Build da aplicação | Executado sem erros reportados | **Aprovado** |
| Servidor de pré-visualização | Ativo e respondendo no ambiente Lovable | **Operacional** |

O resultado acima foi registrado no histórico de execução do projeto Lovable. A sincronização do projeto com o commit `d5a54454264f520c3fe50b7f5546fe5724a688da` foi conferida novamente durante o encerramento. A homologação considera a execução no ambiente real do projeto, e não atribui os resultados à execução do GitHub Actions.

### Diagnóstico do GitHub Actions

- As execuções `49889734678` e `49890199665`, assim como a reexecução do job `153753552599`, terminaram antes de qualquer etapa do workflow (`runner_id: 0` / `steps: []`). A falha do runner, portanto, não representa falha dos testes ou do build.
- O diagnóstico obtido no ambiente Lovable atribuiu a impossibilidade de alocar runners à exaustão da cota gratuita de minutos do GitHub Actions para repositórios privados da conta. Esse bloqueio é externo à aplicação e não alterou o código da Fase 26.
- A validação foi concluída no Lovable no mesmo commit, de modo que a ausência de runner do GitHub não impede o encerramento técnico desta fase. O workflow do GitHub permanece como automação indisponível até a renovação da cota ou regularização do limite de uso; não foram alterados plano, cobrança, orçamento ou política de execução.
- Não houve mudanças em banco, schema, migrations, RLS, triggers, RPCs, permissões ou fluxos de aprovação durante a homologação.

## Conclusão e encerramento

**STATUS: FASE 26 HOMOLOGADA E ENCERRADA**

A Fase 26 — Central de Aprovações está **formalmente concluída**. A modularização, os filtros e a busca contextual, os indicadores da competência e os ajustes de responsividade permanecem registrados na branch `main`. A validação realizada no ambiente Lovable sincronizado com o commit `d5a54454264f520c3fe50b7f5546fe5724a688da` registrou 11/11 testes focados aprovados, 513 testes aprovados na suíte geral, compilação sem erros e build operacional.

A indisponibilidade do runner do GitHub Actions fica documentada como limitação externa de cota de execução, sem pendência de código para esta fase. **Não há itens técnicos da Fase 26 pendentes para impedir seu encerramento.**
