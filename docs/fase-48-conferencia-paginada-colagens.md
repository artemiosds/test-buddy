# Fase 48 — Conferência paginada de colagens em lote

## Objetivo
Permitir revisar o conteúdo completo de colagens extensas sem renderizar centenas ou milhares de linhas de uma só vez e sem limitar a conferência às primeiras 100 alterações.

## Entrega
- Dividir a prévia em páginas de até 100 alterações.
- Exibir a faixa atual e o total de alterações, com navegação anterior/próxima.
- Manter a tabela em altura limitada e o diálogo acessível.
- Exibir mensagem explícita quando a colagem não produzir alterações.
- Preservar o plano integral, inclusive alterações que não estão na página visível; a paginação afeta somente a apresentação.
- Preservar o botão e callback de confirmação, que continuam aplicando o plano completo pela fila de salvamento existente.

## Proteções
- Nenhuma alteração nas funções planFrequencyPaste e applyFrequencyPaste, normalização, elegibilidade, seleção de células ou contagem de células ignoradas.
- Nenhuma alteração em autosave, fila serial de gravação, persistência, payload, consultas, permissões, isolamento por unidade, aprovação, exportação ou banco de dados.
- Sem migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Verificação
- Teste de componente adicionado para percorrer as páginas 1, 2 e 3 de uma prévia com 205 alterações, verificar limites de navegação e confirmar que o plano completo continua intacto.
- A execução do Vitest permanece pendente até haver runtime/dependências do projeto disponíveis; não é tratada como bloqueio para esta melhoria visual isolada.
