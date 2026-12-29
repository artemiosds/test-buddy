# Fase 47 — Estados inteligentes das grades de frequência

## Auditoria

As duas grades já tinham estilos CSS preparados para estados de carregamento, erro e vazio. No entanto, a interface ainda exibia texto simples dentro da tabela. Efetivos já mostrava um alerta de falha com nova tentativa fora da grade; Contratados não expunha `isError` nem `refetch` da consulta principal e podia mostrar a mensagem de ausência de profissionais após uma falha de rede/consulta.

## Implementação

- Criado `FrequencyGridState`, componente compartilhado para estados de carregamento, falha e resultado vazio.
- A apresentação utiliza os estilos de estado já existentes, com indicador de progresso, ícones semânticos e mensagens acessíveis por `role=status`.
- Contratados agora distingue erro de consulta de resultado vazio e oferece ação `Tentar novamente` usando o `refetch` da mesma query.
- Efetivos preserva o alerta de erro e a ação de nova tentativa já existentes; quando há erro, não apresenta simultaneamente uma falsa mensagem de grade vazia.
- Os resultados vazios distinguem falta de competência/unidade, ausência de profissionais no contexto e ausência de correspondências nos filtros.
- Quando filtros impedem resultados, a ação `Limpar filtros` chama o mesmo handler já existente, que mantém a proteção de flush antes da troca de contexto.

## Preservação

Nenhuma query, chave, condição `enabled`, consulta SQL/PostgREST, filtro ou regra de negócio foi alterada. Não houve mudança em autosave, fila serial, salvamento, cálculos, payload, permissão, escopo por unidade, aprovação, retificação, PDF/XLSX ou estrutura do banco. Nenhuma migration, policy RLS, trigger ou RPC foi alterada.

## Testes

Foram adicionados testes de componente para anúncio acessível do carregamento, resultado vazio filtrado e acionamento de `Limpar filtros`, estado de erro e nova tentativa.

Os testes foram adicionados, mas não executados em Vitest neste ambiente; não são declarados como aprovados.
