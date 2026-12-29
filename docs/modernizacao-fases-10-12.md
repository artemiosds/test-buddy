# Modernização — fases 10 a 12

Base: `ebc835d12aba1538d69577343466927f58b4da39`, main de `artemiosds/gestaosaude-sms`.

## 10 — Gestão por competência

Busca por mês/ano/descrição, filtros e contadores de status na lista. O detalhe permite buscar unidades vinculadas, filtrar situação e consultar folhas e aprovações na competência correta. Os contadores indicam vínculos de unidades, sem tratá-los como totais de folhas. Nomes de unidades históricas são obtidos pela relação do vínculo, mantendo a lista de unidades ativas para novas vinculações.

Criação e edição preservam os handlers atuais. O ciclo de status é validado no servidor e a permissão é verificada no escopo da secretaria. Encerramento manual continua exigindo justificativa quando há folhas pendentes; reabertura exige motivo. Competências arquivadas podem ser restauradas explicitamente para o estado aberta, com justificativa obrigatória e evento contendo status anterior/novo.

A relação unidade–competência removida logicamente pode ser reativada sem criar uma segunda linha nem alterar seu identificador. A operação valida unidade ativa e secretaria correspondente e registra no audit_log as relações novas, removidas e restauradas. A restauração se limita ao vínculo da unidade com a competência: não restaura linhas de frequência excluídas/transferidas, não recompõe lançamentos e não altera histórico financeiro.

## 11 — RH e estrutura

Navegação entre RH, profissionais, unidades, setores e cargos com as mesmas permissões do menu. Unidades têm filtro de status na consulta existente e atalho de cadastro sem responsável. A indicação de responsável/CSV se limita aos registros carregados, com orientação para carregar mais. Setores têm busca e filtro na página atual, com total da unidade separado. Tabelas oferecem rolagem horizontal; a lista de unidades utiliza cores semânticas para ambos os temas. O teclado nos controles internos não dispara a navegação do contêiner.

As operações de cadastro, transferência, ativação, exclusão lógica, anexos e validação de confirmação foram preservadas. O mesmo componente de navegação do workspace de RH também está presente nas telas de Profissionais e Cargos/Funções. Nome, CPF e Matrícula na grade de Profissionais usam debounce compartilhado; os KPIs aplicam os mesmos filtros textuais e o filtro Gestor não retorna contagens indevidas quando não há IDs correspondentes. Não há nova consulta integrada que crie linhas de frequência ou reinterprete vínculos históricos.

## 12 — Piso da Enfermagem

Abas controladas com atalhos para profissionais, divergências, pendências e histórico. Busca local nas pendências e mensagens distintas para carregamento, erro e ausência de resultados. Seleção/detalhe são limpos ao mudar o contexto dos filtros, evitando exportar uma seleção do contexto anterior.

Histórico de importações carrega somente em Importações/Auditoria; resumo de consolidação somente em Consolidação/Auditoria. São duas consultas a menos na entrada em Resumo, mantendo cache e atualização manual das abas pertinentes. A busca remota combinada por nome e CPF aguarda 300 ms após a digitação e a consulta de profissionais mantém cache de 20 segundos; os campos continuam respondendo imediatamente. Dados necessários aos indicadores, modelos, lista e contagem de pendências continuam disponíveis. Importações, extração, cálculos, modelos e relatórios mantêm seus handlers e regras originais.

## Verificação

- TypeScript: aprovado.
- 27 testes selecionados de autosave, navegação, fila de patches, prazo e atalhos: aprovados; teste adicional de erro/carregamento/nova tentativa: aprovado.
- Build de produção: aprovado.
- Sem migration, alteração de backend, RLS, trigger, enum ou escrita de teste em produção.
- Homologação de perfis e concorrência entre sessões não foi presumida a partir destes testes.

## Atualização após integração do PR #5 — 11/12/2026

O PR #5 foi integrado à `main` por squash no commit `7a245cec16ffc5e37ff1cddad56f78921c90ddb2`. Ele complementa esta fase com validação explícita de transições, restauração justificada de competências arquivadas, restauração/auditoria de vínculos unidade–competência e os ajustes de navegação/debounce descritos acima.

Validação do HEAD do PR antes do merge: CI concluído com sucesso — instalação pelo lockfile, regressões críticas (113 testes), build de produção, suíte completa (420 testes em 73 arquivos) e TypeScript. A revisão automatizada do código no mesmo commit concluiu sem apontamentos. O CI de push disparado após o squash na `main` também concluiu com sucesso no run #39 (`48804754960`), incluindo instalação, regressões críticas, build, suíte completa e TypeScript.

Não houve migration, nova tabela/coluna, alteração de RLS/RPC/trigger, escrita de dados reais ou publicação da aplicação nesta etapa.
