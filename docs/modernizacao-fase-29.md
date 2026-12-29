# Fase 29 — Consulta de Profissionais e Dossiê Funcional

**Repositório:** `artemiosds/gestaosaude-sms`  
**Branch:** `main`  
**Situação:** concluída e homologada em 17/12/2026, com base na auditoria operacional informada pelo proprietário.

## Primeira entrega — Consulta de Profissionais

A listagem foi modernizada com hierarquia visual, cabeçalho fixo, ações compactas, paginação e estados vazios/erro distintos. O operador reportou a auditoria operacional com 527 testes aprovados e build/servidor HTTP 200.

O ajuste complementar de TypeScript foi aplicado em commit separado: o mock `professionals.data` de `frequency-professionals.test.tsx` agora declara explicitamente o tipo `{ rows: any[]; count: number } | undefined`, cobrindo o estado de erro já exercitado pelo teste.

## Segunda entrega — Dossiê Funcional

O dossiê foi reorganizado para leitura rápida, com:
- identificação do profissional e indicação explícita de somente leitura;
- dados cadastrais disponíveis na consulta: matrícula, cargo, função, vínculo, unidade e setor;
- competência selecionada e estado do lançamento, diferenciando consulta em andamento, falha e ausência real de lançamento;
- histórico compacto de Efetivos e Contratados com os mesmos indicadores já exibidos e até 12 registros recentes;
- atalhos para abrir a folha da unidade e o cadastro completo.

## Limites de escopo e preservação

- Não foram adicionadas consultas de escrita nem controles de edição.
- As consultas Supabase já existentes para `frequencia_profissional` e `frequencias_contratados` foram preservadas.
- O limite de histórico permanece em até 12 registros recentes.
- Não foram alterados schema, tabelas, migrations, RLS, permissões, cálculos, autosave ou regras de aprovação.
- Os estados da competência passam a refletir o carregamento e erro da consulta já usada pela listagem; não substituem a autorização nem o escopo de unidade.

## Homologação concluída

Auditoria operacional informada pelo proprietário após o commit de fechamento `ae5843b`:
- TypeScript estrito (`tsc --noEmit`): zero erros.
- Testes focados: 5/5 aprovados (3 em `frequency-professionals.test.tsx` e 2 em `frequency-professional-dossier.test.tsx`).
- Suíte geral Vitest: 529 testes aprovados.
- Build/servidor: HTTP 200, sem erros de rotas.
- Preservação: escopo de unidade, consultas Supabase e RLS intactos; dossiê estritamente somente leitura.

A Fase 29 está oficialmente encerrada. Os resultados acima são registrados como evidência reportada pelo proprietário; não foram reexecutados neste ambiente. Não foram executadas GitHub Actions.
