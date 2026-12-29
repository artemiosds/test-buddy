# Fase 49 — Avisos de validação acessíveis nas células numéricas

## Objetivo
Tornar os avisos existentes das células numéricas compreensíveis também por leitores de tela, sem alterar a validação, a digitação ou a persistência.

## Entrega
- Marcar a célula como inválida com `aria-invalid` somente quando a função validate existente retornar uma mensagem.
- Associar a mensagem existente à célula via `aria-describedby`, usando texto visualmente oculto para manter o layout compacto.
- Preservar a dica nativa `title` e os estilos `data-invalid` atuais.
- Não criar mensagens, limites ou critérios novos; a fonte continua sendo a função validate fornecida pelo consumidor.

## Proteções
- Nenhuma mudança em valores, normalização pt-BR, onInput, onChange, navegação por teclado, colagem TSV ou autosave.
- Nenhuma alteração em consultas, cálculos, regras de negócio, permissões, escopo, aprovação, exportação ou estrutura de banco.
- Sem migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Verificação
- Testes adicionados para campo inválido com mensagem acessível e campo válido sem atributos de erro.
- Execução do Vitest focado pendente de runtime/dependências do projeto; não bloqueia esta melhoria pontual de acessibilidade.
