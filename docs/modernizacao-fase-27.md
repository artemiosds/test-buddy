# Fase 27 — Modernização da Central de Pendências e Retificações

## Escopo

A Fase 27 complementa a Central de Aprovações sem alterar a rota institucional `/pendencias`. A visão de retificações foi incorporada ao contexto principal de frequências, usando a competência, unidade, vínculo e escopo institucional já selecionados pelo usuário.

## Entregas

### Visão centralizada

- Painel de folhas com status `devolvida` e `com_pendencias` na área `/frequencias`.
- Indicadores de folhas devolvidas, linhas com apontamento, folhas aguardando reenvio e unidades envolvidas.
- Busca e filtros existentes de competência, unidade e vínculo são reaproveitados; a ação de limpar filtros permanece no contexto da página.
- Lista apresenta a unidade, o vínculo, o setor quando aplicável, o total de profissionais, a quantidade de linhas apontadas e o atalho para abrir a folha correspondente.
- Estados de carregamento, erro de listagem e ausência de folhas são distintos. A interface não apresenta um estado vazio enganoso enquanto as consultas carregam ou falham.

### Identificação dos apontamentos na grade

- Novo utilitário `src/lib/frequencia-retificacao.ts` identifica rejeições e justificativas explícitas (`observacao_analise` / `justificativa_devolucao`), além dos estados de devolução próprios dos vínculos que os utilizam.
- Uma linha comum com status `pendente` ou `aprovada`, sem justificativa, não é classificada como apontamento.
- O filtro da grade passou a mostrar somente linhas efetivamente rejeitadas ou com observação/justificativa registrada.
- Linhas apontadas recebem destaque semântico discreto: âmbar para devolução/pendência e vermelho suave para rejeição explícita. O status e o motivo ficam visíveis na própria linha.
- A consulta da grade de contratados passou a carregar a justificativa também na leitura consolidada; não há mudança na gravação dos lançamentos.

### Histórico de devolução

- Novo componente `HistoricoRetificacao` consulta primeiro `frequencia_historico`.
- Para folhas sem registro correspondente na tabela nova, ou quando ela não estiver disponível, usa fallback em `frequencia_aprovacoes`.
- Exibe ação, autor, perfil quando disponível, data/hora e observação exata do avaliador.
- Falhas de histórico são isoladas da edição e do autosave: a grade permanece utilizável.

### Reenvio seguro

- O diálogo de envio identifica explicitamente quando se trata de retificação e explica a preservação das linhas já validadas.
- Antes do reenvio, a aplicação aguarda o `flush` do mecanismo serial existente e exige confirmação positiva da gravação e fila sem operações pendentes.
- Em falha de persistência, a operação de reenvio é interrompida e a folha permanece sem nova submissão.
- As funções server-side de envio continuam responsáveis por reclamar somente folhas/linhas elegíveis e preservar registros aprovados. Essas funções não foram alteradas.

## Garantias de preservação

- Nenhuma migration, alteração de schema, tabela, coluna, trigger, RLS ou política de acesso foi criada/modificada.
- A rota institucional `/pendencias` não foi modificada.
- `src/lib/prazo-envio.ts` e o desbloqueio existente para folhas em retificação permanecem intactos.
- RPC `reabrir_folha_aprovada` não foi modificada.
- O hook de autosave serial, os checkpoints de contingência offline e os fluxos existentes de gravação não foram reescritos.
- Nenhum cálculo financeiro, snapshot, regra de folha, permissão, vínculo de unidade ou escopo por setor foi alterado.
- As consultas novas respeitam o `unitScope` existente e filtram os dados por competência, unidade e setor.

## Arquivos envolvidos

- `src/routes/_authenticated/frequencias.tsx`
- `src/components/frequencias/RetificacoesOverview.tsx`
- `src/components/frequencias/RetificacoesOverview.test.tsx`
- `src/components/frequencias/HistoricoRetificacao.tsx`
- `src/components/frequencias/frequency-grid-tools.tsx`
- `src/components/frequencias/frequencias-efetivos-page.tsx`
- `src/components/frequencias/frequencias-contratados-page.tsx`
- `src/components/frequencias/enviar-folha-dialog.tsx`
- `src/lib/frequencia-retificacao.ts`
- `src/lib/frequencia-retificacao.test.ts`
- `src/lib/frequencias-contratados.functions.ts` (somente campos adicionais de leitura)

## Validação

Foram adicionados 12 testes Vitest: 9 para classificação de apontamentos/portão de persistência e 3 para apresentação dos indicadores, lista e estados vazios/erro.

Validação isolada executada neste ambiente:
- TypeScript estrito do utilitário de retificação: aprovado.
- 10 verificações de comportamento isoladas: aprovadas.

A homologação técnica integral posterior foi informada pelo proprietário em 17/12/2026, no ambiente operacional do projeto:
- Suíte completa: 521 testes aprovados.
- TypeScript estrito (`tsc --noEmit`): zero erros.
- Build/servidor: HTTP 200, sem erros de compilação de rotas.
- Preservação: regras de negócio, banco, RLS, autosave e cálculos financeiros intactos.

Esse resultado cobre a suíte geral já incluindo os testes da Fase 27 e foi reportado pelo proprietário; não foi reexecutado nesta sessão. A falha histórica do GitHub Actions em 16/12 continua sendo apenas uma indisponibilidade pré-runner e não representa falha de código.

Comandos de homologação:
- `bunx vitest run src/lib/frequencia-retificacao.test.ts src/components/frequencias/RetificacoesOverview.test.tsx`
- `bunx vitest run --maxWorkers=2`
- `npx tsc --noEmit`
- `npm run build`

## Situação

Implementação da Fase 27 registrada na branch `main`. A homologação técnica de suíte completa, TypeScript integral e build foi informada pelo proprietário em 17/12/2026, conforme os resultados registrados acima. Esta atualização não declara uma nova sessão autenticada de homologação de todos os perfis.
