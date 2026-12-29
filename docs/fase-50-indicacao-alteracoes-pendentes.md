# Fase 50 — Identificação de alterações pendentes nas grades

## Objetivo
Dar visibilidade imediata às linhas que possuem alterações locais ainda não confirmadas pelo servidor, usando exclusivamente o estado `_dirty` já mantido pelas duas folhas.

## Entrega
- Efetivos e Contratados passam a expor `data-dirty` na linha a partir de `l._dirty`.
- Sinalização discreta na primeira coluna e ponto de estado na identificação do profissional.
- Texto oculto para tecnologias assistivas informa que existem alterações aguardando salvamento.
- O indicador some somente quando o estado já existente `_dirty` é limpo pelo fluxo atual após confirmação do snapshot pelo servidor.

## Proteções
- Nenhum estado novo de persistência ou temporizador foi criado; o indicador apenas lê `_dirty`.
- Nenhuma alteração no debounce de 300 ms, fila serial, snapshots, retry, flush, contingência ou autosave.
- Nenhuma mudança em payload, funções de gravação, cálculos, validações, filtros, consultas, permissões, escopo, aprovação, exportação ou banco de dados.
- Sem migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Verificação
- Testes de componente adicionados para a presença e ausência do indicador conforme o estado pendente.
- Revisão estática das duas folhas confirma que o atributo é derivado diretamente de `l._dirty`.
- Execução do Vitest permanece pendente até haver runtime/dependências do projeto; não bloqueia esta melhoria visual de baixo risco.
