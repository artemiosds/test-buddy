# Fase 31 — Gestão e Cadastro Geral de Profissionais

**Situação:** Fase 31 oficialmente concluída e 100% homologada pelo proprietário em 17/12/2026 (commit `206ce628`).

## Objetivo

Modernizar a tela principal de Gestão e Cadastro Geral de Profissionais (`/profissionais`) após a consolidação da Consulta de Profissionais (Fase 29) e da Ficha Funcional Individual (Fase 30). O foco desta fase é melhorar a ergonomia do RH sem mudar processos de cadastro, vínculo, lotação, autorização ou persistência.

## Auditoria anterior à implementação

A auditoria técnica da rota de aproximadamente 2.855 linhas identificou e delimitou as invariantes informadas pelo proprietário:

- `useUnitScope()` e `UnidadeFilter` aplicam o escopo e o bloqueio de unidade dos perfis não globais.
- `useProfessionalRealtime()` mantém a invalidação das consultas cadastrais.
- Busca global e filtros de identificação mantêm debounce de 300 ms.
- Os filtros combinados existentes incluem nome, CPF, matrícula, unidade, vínculo, status, cargo, função, setor, categoria Piso, categoria consolidada e gestor.
- Os cinco KPIs são consultas separadas ao Supabase com `count: "exact", head: true`; quatro consideram os filtros compatíveis da página e o indicador de unidades ativas mantém seu escopo próprio.
- Permissões de criação, edição, arquivamento, dados AGILI, bancários e salariais permanecem nos mesmos gates.
- Salvamento segue por `saveProfissionalComplete`; arquivamento segue pela RPC `arquivar_profissional`.
- Importação de profissionais, importação de salários PDF e exportações XLSX/PDF permanecem disponíveis conforme as permissões existentes.

## Entrega 1 — Listagem, indicadores e painel de filtros

### Melhorias de apresentação

- Ações do cabeçalho reorganizadas em grade responsiva, mantendo Importar Profissionais, Importar Salários PDF, Exportar Excel, Exportar PDF e Novo Profissional, com os gates existentes.
- Os cinco cartões continuam usando o componente institucional `KpiCard`; a grade passou a distribuir os cartões em pontos de quebra mais equilibrados.
- Barra de busca, seletor de ordenação e alternância tabela/cards foram isolados em `src/components/profissionais/ProfessionalListControls.tsx`, com nomes acessíveis e controles responsivos.
- Atalhos Todas as Situações, Ativos, Férias, Licenças, Afastados e Desligados continuam ligados aos mesmos valores de status.
- Painel avançado passou a identificar sua finalidade, destacar o total de filtros ativos e manter a ação Limpar filtros junto aos controles.
- Os doze campos de filtro atualmente existentes foram extraídos para um componente de apresentação; opções e callbacks permanecem ligados aos mesmos estados e lookups da rota.
- A limpeza redefine os filtros existentes; o efeito já existente de reset de paginação por mudança de filtro retorna a listagem à primeira página.

### Testes adicionados

Arquivo: `src/components/profissionais/ProfessionalListControls.test.tsx`.

Quatro casos focados cobrem:
1. Renderização dos doze campos, contador de filtros ativos e ação Limpar filtros.
2. Contagem de campos textuais, múltiplas seleções e filtro Gestor.
3. Preservação das sete opções de ordenação e apresentação do critério selecionado.
4. Busca global e atalhos rápidos de situação ligados aos callbacks recebidos.

## Invariantes preservadas por escopo

- Consulta principal, filtros server-side, chaves de ordenação e paginação existentes.
- Os cinco KPIs com contagem exata no servidor, sem cálculo limitado aos registros da página.
- Escopo de unidade, `useUnitScope()`, `UnidadeFilter` e `useProfessionalRealtime()`.
- Debounces de 300 ms, sincronização dos filtros e reset de página.
- Permissões de criar, editar, excluir/arquivar e visualizar/editar dados protegidos.
- `saveProfissionalComplete`, schema Zod, RPC `arquivar_profissional` e payloads.
- Fluxos de importação, exportação e os diálogos existentes.
- Nenhuma alteração em tabelas, views, migrations, RPCs, triggers ou políticas RLS.

## Homologação da Entrega 1 — concluída em 17/12/2026
Auditoria operacional informada pelo proprietário:
- TypeScript estrito (`tsc --noEmit`): zero erros.
- Testes focados de `ProfessionalListControls.test.tsx`: 4/4 aprovados.
- Suíte geral Vitest: 536 testes aprovados, contra 532 na validação anterior.
- Servidor/preview: HTTP 200 em `/auth` e `/profissionais`; logs do observador de compilação sem falhas.
- Invariantes confirmadas: `useUnitScope()`, `useProfessionalRealtime()`, cinco KPIs com `count: "exact", head: true`, `saveProfissionalComplete`, RPC `arquivar_profissional`, permissões e fluxos de importação/exportação preservados.
- Nenhuma tabela, trigger, RPC ou política RLS alterada.

Os resultados desta homologação foram fornecidos pelo proprietário e são registrados como auditoria do ambiente operacional; não foram reexecutados neste ambiente.

## Entrega 2 — Tabela, paginação e estados de tela
- [x] Implementada área rolável de tabela com cabeçalho fixo, ativada apenas nesta listagem e com largura mínima adequada para leitura horizontal.
- [x] Mantidas linhas alternadas (zebra suave), colunas tipadas e ações compactas sem quebra de linha.
- [x] Estado de falha da consulta principal separado do estado vazio, com botão institucional de nova tentativa.
- [x] Dados anteriores continuam visíveis em caso de falha de atualização; quando não há dados prévios, não é exibido falso estado vazio.
- [x] Estado vazio em Cards alinhado ao componente institucional `EmptyState`; skeleton de carregamento com indicação acessível de ocupado.
- [x] Paginação server-side existente mantida, com 25, 50 e 100 registros por página e controles desativados durante atualização.
- [x] Testes de regressão adicionados para viewport sticky/zebra, estado busy e seletor de quantidade por página.
- [x] Homologação dos testes focados de tabela/paginação e QueryFeedback: 7/7 aprovados, conforme resultado informado pelo proprietário.
- [x] Homologação de TypeScript estrito (0 erros), suíte Vitest completa (539 aprovados) e build/preview HTTP 200, conforme resultado informado pelo proprietário.

### Homologação da Entrega 2 — informada pelo proprietário (17/12/2026, 10:44)

- TypeScript estrito: 0 erros.
- Testes focados: 7/7 aprovados (DataTable 3/3, Pagination 3/3, QueryFeedback 1/1).
- Suíte geral: 539 testes aprovados.
- Servidor/preview: HTTP 200 OK; logs de compilação informados como limpos.
- Invariantes funcionais confirmados: `stickyHeader` opcional e retrocompatível; dados anteriores preservados em erro de atualização; retry disponível; paginação 25/50/100 desabilitada durante busca; ações compactas acessíveis.
- Homologação registrada conforme resultados informados pelo proprietário, sem atribuir execução independente ao assistente.

## Entrega 3 — Modal de cadastro e edição

## Auditoria preliminar da Entrega 3 — cadastro e edição

A leitura de `ProfissionalFormBody` e do schema `src/lib/schemas/profissional.schema.ts` confirmou que o formulário atual possui **três abas**, e não quatro:

1. **Dados Pessoais & Endereço** — foto, identificação, CPF, dados pessoais e endereço.
2. **Vínculo & Lotação** — matrícula, secretaria/unidade/setor, cargo/função/vínculo, status e situação funcional, gestor, admissão, carga horária e atuação ESF. Na mesma aba existem blocos condicionais para configuração AGILIBlue, dados bancários e dados salariais.
3. **Profissionais & Conselhos** — conselho de classe, número, UF, validade e observações.

### Regras que devem permanecer intactas na Entrega 3

- A abertura do modal continua condicionada às permissões de criação/edição já existentes na rota.
- Campos AGILIBlue continuam dependentes da natureza do vínculo e de `canEditAgili`; sem a permissão atual, os campos permanecem somente leitura/desabilitados.
- Bloco bancário continua condicionado a `canSeeBanco` e às naturezas de vínculo já previstas; edição segue o gate `canEditAgili`.
- Bloco salarial continua condicionado a `canSeeSalario`, recebido da permissão salarial ou do perfil Master.
- O formulário continua usando `react-hook-form`, `zodResolver(profissionalSchema)`, `saveProfissionalComplete` e a mesma submissão/reset do modal.
- Transformações do schema para valores vazios/nulos, enums, números, CPF, status e situações funcionais não devem ser alteradas.
- Payload, nomes de campos, queries de lookups, upload de foto e permissões não pertencem ao escopo visual.

**Decisão de escopo:** a Entrega 3 deve modernizar a hierarquia e a disposição visual das três abas existentes. Não criar uma quarta aba nem transferir campos condicionais sem uma justificativa funcional e autorização específicas.

- [x] Navegação das três abas modernizada com ícones, descrições, hierarquia visual e estado ativo acessível, mantendo os valores `pessoais`, `vinculo` e `profissional`.
- [x] Cabeçalho orientativo por etapa; painéis com espaçamento, bordas e contraste consistentes; área de foto agrupada visualmente.
- [x] Blocos condicionais AGILIBlue, bancário e salarial com acabamento visual consistente, sem alterar suas condições de exibição/edição.
- [x] Testes do componente de navegação: três abas acessíveis e nomes conferidos.
- [x] Revisão estática: nomes e ordem dos campos preservados; schema Zod, permissões, upload, consultas e fluxo de submissão/payload mantidos.
- [x] Homologação informada pelo proprietário: TypeScript estrito com 0 erros; servidor/preview HTTP 200; invariantes, 48 campos, chaves das três abas, permissões condicionais, schema Zod e `saveProfissionalComplete` confirmados.
- [x] Diagnóstico do teste de alternância no JSDOM: o Radix UI Tabs requer o evento de mouse principal; teste atualizado de `fireEvent.click(tab)` para `fireEvent.mouseDown(tab, { button: 0, ctrlKey: false })`, sem alterar o componente de produção.
- [x] Teste focado após o ajuste: 2/2 aprovados em `ProfessionalFormTabsList.test.tsx`, conforme homologação operacional do proprietário.
- [x] TypeScript estrito: 0 erros; suíte geral Vitest: 537 testes aprovados em 96 arquivos; servidor/preview HTTP 200; logs de compilação limpos, conforme homologação operacional do proprietário.
- [x] Invariantes finais confirmadas pelo proprietário: banco, migrations, RLS, triggers e RPCs intocados; 48 campos, schema Zod, `saveProfissionalComplete` e permissões condicionais preservados.

### Encerramento oficial — 17/12/2026

A Fase 31 está oficialmente concluída e 100% homologada no ambiente operacional do Lovable, no commit `206ce628`. As evidências de execução acima foram fornecidas pelo proprietário e são registradas como homologação operacional; não representam testes reexecutados de forma independente neste ambiente.

O ciclo de modernização de Recursos Humanos está consolidado:
- **Fase 29:** Consulta rápida e Dossiê Funcional nos lançamentos (`/frequencias`).
- **Fase 30:** Ficha Funcional Individual, com 11 abas (`/profissionais/$id`).
- **Fase 31:** Gestão, Listagem e Cadastro de Profissionais (`/profissionais`).

**Resultado:** três fases homologadas; nenhuma alteração estrutural de banco nesta Fase 31; código e documentação encerrados em `main`.
