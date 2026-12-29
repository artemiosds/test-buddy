# Fase 33 — Modernização Ergonômica da Gestão de Frequências

**Data:** 17/12/2026  
**Escopo:** `/frequencias`, folhas de Efetivos e Contratados.

## Objetivo e decisão final de UX

A primeira proposta de cockpit compacto foi revista após avaliação de usabilidade. Os operadores precisam acessar os módulos e filtros de situação sem menus escondidos nem controles pequenos. A versão final mantém níveis visuais separados e controles de uso frequente abertos.

## Estrutura visual final

- `PageHeader` institucional com o título Gestão de Frequências.
- Card Contexto Compartilhado com Competência e Unidade claramente rotuladas, status da competência e indicação de unidade vinculada ao perfil.
- Cards de navegação grandes para Visão geral, Efetivos, Contratados e Consultar profissionais, com ícones, título, subtítulo, indicação Atual e atalhos institucionais sujeitos às permissões.
- Em Efetivos e Contratados: busca, Cargo, Função, Setor e Situação visíveis diretamente na página; em Contratados, filtros cadastrais específicos também ficam abertos.
- KPIs e Status da Unidade apresentados em seção aberta.
- Contador, resumo Dias/Faltas/Atestados e inconsistências no fluxo normal abaixo da grade. Não há dock flutuante cobrindo as últimas linhas.
- Linha de totais da tabela sem congelamento vertical; apenas Matrícula e Profissional permanecem congeladas horizontalmente.
- Grade ERP mantém seus recursos atuais de edição, teclado, colagem, salvamento e rolagem.

## Invariantes de negócio

- Nenhuma migration, tabela, coluna, política RLS, trigger ou RPC foi modificada nesta fase.
- `folha-financeira.ts`, `frequencia-retificacao.ts`, `frequencia-pre-envio.ts` e cálculos de horas/somas não foram alterados.
- Os mecanismos atuais de autosave/contingência, flush de navegação, fila serial e cache local permanecem nos componentes/hooks existentes.
- Checagens de `usePermissions()`, `useUnitScope()`, bloqueios por prazo/status e escopos de unidade foram preservados.
- Os handlers e geradores existentes de PDF Oficial e Excel Oficial foram mantidos.

## Alterações principais

- `82f59ab`: layout inicial da área de trabalho.
- `934c4b6`: restauração de PageHeader, card de contexto, cards de navegação e filtros abertos; remoção do dock flutuante.
- `a7aa111`: neutralização do sticky vertical do rodapé interno da tabela.

## Situação real da homologação

A revisão estática do código confirmou a estrutura final, os filtros visíveis, os cards, a ausência do dock e o congelamento horizontal limitado às duas colunas de identificação.

O projeto Lovable informa `status=ready`, `error=null` e o commit `a7aa111`. A aba do editor previamente aberta ainda exibiu uma mensagem de build malsucedido/desatualizado de um commit anterior; o estado atual da prévia não pôde ser reaberto por esta sessão.

**Ainda não foi possível executar a homologação automatizada neste ambiente:** não foram executados `bunx tsc --noEmit`, `bunx vitest run` nem build local. O container não tem checkout do repositório e não consegue acessar GitHub pela rede; o commit atual também não apresenta check-runs/status de CI. GitHub Actions não foi iniciado.

Para encerrar formalmente a homologação, ainda é necessário executar:
1. `bunx tsc --noEmit` — exigir zero erros.
2. `bunx vitest run src/components/frequencias/` — exigir todos os testes verdes.
3. Build de produção.
4. Abrir as rotas `/frequencias?aba=efetivos` e `/frequencias?aba=contratados`, confirmar HTTP 200 e testar alternância preservando competência/unidade.
5. Conferir visualmente em desktop e telas menores, incluindo rolagem horizontal/vertical e ausência de sobreposição.
6. Testar busca, filtros, autosave, colagem, exportações, aprovação/retificação e foco de inconsistências no perfil autorizado.

A Fase 33 permanece **implementada e com homologação técnica pendente**. Não deve ser marcada como 100% homologada até a conclusão dos itens acima.
