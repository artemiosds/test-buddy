# Fase 52 — Modernização do Resumo Operacional das Folhas de Frequência

**Data:** 21/12/2026  
**Repositório:** `artemiosds/gestaosaude-sms`  
**Escopo:** camada de apresentação das folhas de Efetivos e Contratados.

## Entrega

### Indicadores operacionais
- Os KPIs foram organizados em dois grupos: **Situação funcional** e **Lançamentos da folha**.
- Permaneceram os mesmos 11 indicadores, suas propriedades, valores, fonte e formatação numérica.
- O layout se adapta a telas largas, médias e estreitas sem adicionar consultas, cálculos ou dependências.

### Conferência cadastral
- O painel informa que a contagem representa profissionais com alertas cadastrais.
- O estado sem inconsistências recebe uma mensagem explícita.
- Cada item mantém os alertas derivados por `derivarAlertas`.
- A seleção continua fechando o painel e executando o callback `onGoto` existente.

### Resumo de dias, faltas e atestados
- O rodapé organiza a conferência cadastral e o resumo de frequência em painéis responsivos.
- O total é identificado como referente às linhas exibidas após a aplicação dos filtros, evitando confusão com o total irrestrito da competência.
- Quando uma linha está selecionada, os três valores individuais continuam sendo apresentados com o nome do profissional.
- A variante compacta permanece compatível e passa a usar a mesma identificação semântica.

## Integridade do fluxo

Nenhum cálculo, agregação, filtro, seleção de linha, consulta, autosave, fila serial, persistência, payload, navegação, colagem, fluxo de aprovação, retificação, exportação, permissão ou escopo de unidade foi alterado.

Não foram modificados banco de dados, migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Validação

- Testes focados adicionados para agrupamento dos KPIs, central de inconsistências vazia, resumo da grade, resumo individual e variante compacta.
- Execução do Vitest e build de produção: **pendente**, pois o ambiente conectado nesta sessão não disponibilizou o runtime/dependências do projeto.
- A publicação do código não deve ser tratada como homologação automatizada concluída.
