# Fase 32 — Modernização da Gestão de Pessoas

**Situação:** Fase 32 oficialmente encerrada em 17/12/2026. As três entregas foram homologadas pelo proprietário; a Entrega 3 recebeu correção pontual de fechamento JSX. Os resultados operacionais são informados pelo proprietário; o assistente não executou `tsc --noEmit` de forma independente após esse último patch.

## Objetivo

Modernizar o módulo Gestão de Pessoas como continuação do ciclo de Recursos Humanos (Fases 29–31), melhorando leitura, navegação e confiabilidade dos painéis sem alterar fórmulas, persistência, permissões ou regras funcionais.

## Escopo da fase

- Dashboard Executivo (`/gestao-pessoas`).
- Quadro de Lotação (`/gestao-pessoas/lotacao`).
- Situação Funcional (`/gestao-pessoas/situacao-funcional`).
- Distribuição por Setor (`/gestao-pessoas/distribuicao-setor`).

## Auditoria inicial e invariantes

- O Dashboard Executivo exige `dashboard.visualizar`.
- Situação Funcional exige `profissional.visualizar`; as demais páginas mantêm seus gates originais.
- Filtros de competência, unidade e status são validados por `workforceFiltersValidator` e persistidos pela URL com `retainSearchParams`.
- A resolução dos filtros usa `resolveWorkforceFilters` e `mergeWorkforceFilters`; não serão criados estados/filtros paralelos.
- `useUnitScope()` diferencia Master/acesso global e perfis com escopo de unidade. O Master mantém visão global e seletor de unidade; perfis restritos não podem limpar nem ampliar o escopo imposto.
- `useAnalytics` reúne contagens, RPC de resumo, frequência, integridade, alertas, vínculos e distribuição. As consultas e a lógica de agregação ficam fora do escopo visual da Entrega 1.
- Consultas Supabase permanecem somente leitura; RLS e RPCs existentes continuam sendo a autoridade de acesso.
- Os relatórios ABNT, destinos dos atalhos, classificação de situação funcional e significado dos setores permanecem preservados.

## Entrega 1 — Dashboard Executivo

### Melhorias aplicadas

- Navegação interna por âncoras acessíveis para oito seções, mantendo todas as informações visíveis e evitando abas/janelas adicionais.
- Seções passam a ter IDs estáveis, associação `aria-labelledby` entre seção e título e margem de rolagem para a navegação por âncoras.
- Indicador “Período ativo” agora apresenta a competência efetivamente usada por `useAnalytics`, formatada em MM/YYYY. Quando o lookup da competência selecionada não está disponível, informa “Competência selecionada” em vez de exibir um traço enganoso.
- Bloco de alertas usa o componente compartilhado `QueryFeedback`: falha de consulta é diferenciada de ausência real de alertas e oferece nova tentativa.
- Não foram alteradas queries, RPCs, filtros, persistência de URL, seleção de unidade, fórmulas dos KPIs, permissões ou relatório PDF.

### Testes adicionados

Novo arquivo `src/lib/workforce-dashboard.test.ts`:
1. Formatação da competência selecionada como MM/YYYY.
2. Fallback seguro para a competência ativa quando o ID coincide.
3. Competência selecionada não localizada não é confundida com a ativa.
4. Ausência de competência é apresentada como “Não definida”.

## Entregas seguintes

- **Entrega 2:** Quadro de Lotação e Situação Funcional.
- **Entrega 3:** Distribuição por Setor, mantendo explicitamente a regra de que setor é agrupamento complementar/opcional e não pendência cadastral.

## Homologação da Entrega 1 — informada pelo proprietário

- Testes focados: 4/4 aprovados em `src/lib/workforce-dashboard.test.ts`.
- TypeScript estrito: 0 erros.
- Suíte geral: 541 testes aprovados em 97 arquivos.
- Servidor/preview de `/gestao-pessoas`: HTTP 200; logs de build informados como limpos.
- Invariantes confirmadas: `dashboard.visualizar`, `useUnitScope()`, filtros URL, `useAnalytics`, KPIs, relatório ABNT, banco/RLS/triggers inalterados.

Os resultados acima foram fornecidos pelo proprietário como homologação operacional e não foram reexecutados de forma independente neste ambiente.

## Entrega 2 — Quadro de Lotação e Situação Funcional

### Quadro de Lotação

- Painel de filtros com hierarquia visual, contador de filtros ativos e ação de limpeza que retorna aos mesmos sentinelas `__all__`.
- Selects com nomes acessíveis para unidade, setor e cargo.
- Estados de erro/retry e carregamento separados para consulta de situação por unidade e indicadores de responsáveis.
- Indicadores de responsáveis não exibem zero falso quando a consulta falha.
- Badges de situação não exibem zero provisório durante carregamento nem após falha; a exportação PDF fica bloqueada durante carregamento ou falha nas fontes necessárias.
- Resultados em seção própria, com título, descrição, quantidade de combinações e rolagem horizontal responsiva.
- Query keys, filtros controlados, classificação `derivarSituacao`, regras `ehAtivo`/`ehAfastado`, dados consultados e relatório ABNT preservados.

### Situação Funcional

- Escopo atual (rede completa ou unidade selecionada) e base de profissionais não excluídos explícitos.
- `QueryFeedback` diferencia carregamento/falha de ausência de profissionais e oferece nova tentativa.
- Em falha inicial sem dados em cache, cartões e total considerado exibem "—", e o estado vazio não é apresentado como resultado verdadeiro.
- Em falha de atualização com dados em cache, os dados anteriores continuam disponíveis junto ao aviso de falha.
- Exportação PDF fica desabilitada enquanto a consulta está carregando ou em erro.
- KPIs, detalhamento, relatório, regra institucional `kpisDeProfissionais`, consulta, permissão e escopo Master/unidade preservados.

### Testes adicionados

Novo arquivo `src/lib/gestao-pessoas-presentation.test.ts`:
1. Estado padrão sem filtros ativos.
2. Unidade selecionada.
3. Unidade, setor e cargo selecionados.
4. Valores vazios/nulos e sentinela ignorados.

### Homologação da Entrega 2 — informada pelo proprietário

- Testes focados: 4/4 aprovados em `src/lib/gestao-pessoas-presentation.test.ts`.
- TypeScript estrito: 0 erros.
- Suíte geral: 545 testes aprovados em 98 arquivos.
- Preview: HTTP 200 em `/gestao-pessoas/lotacao` e `/gestao-pessoas/situacao-funcional`.
- Invariantes confirmadas: permissão `profissional.visualizar`, escopo Master/unidade, cálculo `kpisDeProfissionais`, `derivarSituacao`, `ehAtivo`/`ehAfastado`, PDF ABNT, banco/RLS/triggers inalterados.

Os resultados acima foram fornecidos pelo proprietário como homologação operacional e não foram reexecutados de forma independente neste ambiente.

## Entrega 3 — Distribuição por Setor

### Auditoria e invariantes

- A rota usa `profissional.visualizar` e `useAnalytics({ unidadeId })`; a consulta existente aplica o filtro de unidade ou as unidades permitidas pelo contexto do usuário, com RLS como autoridade final.
- Cobertura/ausência de setor consideram somente profissionais ativos, usando `derivarSituacao` e `ehAtivo`.
- A igualdade `A = B + C` corresponde a: A = profissionais ativos com unidade; B = os que possuem setor; C = os que não possuem setor.
- Setor é opcional; a aba de profissionais sem setor e os totais são informativos, não uma lista de irregularidades.
- A query, o cálculo do resumo, as regras de classificação, os dados do relatório ABNT e a permissão de edição do link de consulta permaneceram inalterados.

### Melhorias aplicadas

- Corrigida a sincronização da aba ativa com o parâmetro URL `activeTab`: o link “Consultar lista informativa” agora abre a aba “Sem Setor”; seleção manual atualiza a URL; valores desconhecidos voltam ao Ranking.
- Os quatro valores atuais são preservados: `distribuicao`, `cobertura`, `pendencias` e `setores-vazios`.
- Filtro de unidade agrupado em painel com nome acessível.
- Indicadores reorganizados com hierarquia responsiva e descrições mais claras.
- Textos de “pendência/regularização” foram substituídos por linguagem informativa, sem sugerir que profissional sem setor esteja irregular.
- Consulta apresenta loading, erro e retry; falha sem cache não vira contagem zero ou estado vazio falso, enquanto dados anteriores permanecem visíveis durante refetch com falha.
- Botão de exportação fica desabilitado enquanto a consulta está carregando ou em erro.
- A conferência `A = B + C` é explicitamente identificada como regra de consistência; fórmulas e origem dos dados não foram alteradas.

### Testes adicionados

Novo arquivo `src/lib/distribuicao-setor-presentation.test.ts`:
1. Ranking como aba padrão quando não há parâmetro.
2. Preservação dos quatro valores suportados.
3. Fallback seguro para valores desconhecidos/vazios.

### Homologação da Entrega 3

- [x] Testes focados: 3/3 aprovados em `src/lib/distribuicao-setor-presentation.test.ts`, conforme auditoria operacional informada pelo proprietário.
- [x] Suíte Vitest geral: 548 testes aprovados, conforme auditoria operacional informada pelo proprietário.
- [x] Servidor e rotas: HTTP 200 OK, conforme auditoria operacional informada pelo proprietário.
- [x] Correção pontual de TSX: o fechamento `</div>` da linha 514 foi substituído por `</section>`, correspondente à seção aberta na linha 487. A correção trata a divergência de fechamento reportada como causa dos erros TS17008/TS2657.
- [x] Os quatro valores de `activeTab`, a URL, o filtro de unidade, os cálculos e as permissões existentes permanecem preservados; esta correção não altera banco, RLS, RPCs ou triggers.

**Nota de validação:** os resultados dos testes e do servidor acima foram fornecidos pelo proprietário. O assistente aplicou e revisou a troca pontual de JSX, mas não executou `tsc --noEmit` após o patch; portanto, não declara uma execução independente do compilador estrito.

**Encerramento:** Entrega 3 homologada pelo proprietário e Fase 32 oficialmente encerrada em 17/12/2026, conforme auditoria operacional e correção registrada neste commit.
