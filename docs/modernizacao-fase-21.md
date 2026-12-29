# Modernização — Fase 21

Repositório: `artemiosds/gestaosaude-sms`  
Base: `0d8010a4c04c04f8bd31079d69a32f862c2a0c16`, branch `main`.

## Objetivo

Harmonizar os indicadores navegáveis da Central de Comando com o padrão semântico dos cartões KPI compartilhados, sem mudar os destinos nem o escopo das consultas.

## Entregas

- Extração dos tokens de ícone, faixa e brilho para um mapa visual compartilhado, usado pelo `KpiCard` e pela Central de Comando.
- Os seis indicadores da Central passam a comunicar visualmente informação, espera, aprovação, sucesso e correção/atraso, em vez de usar sempre a mesma faixa superior.
- Cartões clicáveis e informativos compartilham altura mínima e alinhamento interno; números e rótulos mantêm posição consistente nos diferentes pontos de quebra da grade.
- Mantida a distinção entre cartão que navega (Link com foco visível) e indicador somente informativo.
- Atalhos prioritários passam a exibir foco por teclado e transições respeitam `prefers-reduced-motion`.
- Estado de carregamento da Central é anunciado e a seção informa quando está ocupada.
- Testes unitários em `src/components/shared/kpi-visual.test.ts` cobrem os sete tons e a separação entre sucesso, atenção e perigo. O Vitest já descobre automaticamente os arquivos `src/**/*.test.ts` e `src/**/*.test.tsx` na suíte padrão.

## Preservação

O componente visual recebe apenas dados já calculados. Consultas, escopo de unidade/secretaria, RLS, filtros, URLs, permissões, ações de aprovação, regras de competência, autosave, cálculos, exportações e histórico permanecem inalterados.

Nenhuma migration, tabela, coluna, RPC, trigger, enum, política RLS ou dado de produção foi alterado. Nenhuma operação real foi executada e não houve deploy.

## Limite de homologação

A compilação e os testes automatizados não substituem a conferência visual autenticada da Central de Comando nos perfis Master, Gestor e Diretor, em desktop e celular. Essa homologação não é declarada nesta fase.
