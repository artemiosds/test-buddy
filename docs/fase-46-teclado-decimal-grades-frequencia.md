# Fase 46 — Ergonomia de entrada numérica nas grades de frequência

## Problema identificado

O componente compartilhado NumberCell renderiza um input type=text com inputMode=text. Nas grades de Efetivos e Contratados, os campos de lançamento são numéricos; em dispositivos móveis, o teclado textual torna a digitação mais lenta e exige troca manual de teclado.

## Implementação

- NumberCell recebeu a propriedade opcional inputMode, tipada a partir dos atributos nativos de input.
- O padrão continua sendo text, preservando todos os consumidores que não solicitarem outro modo.
- Os campos numéricos oficiais de Efetivos e os campos de lançamento de Contratados passam inputMode=decimal.
- Os indicadores SMS de Efetivos permanecem com o modo de texto atual, pois podem ter valores legados textuais.
- type=text foi mantido. Isso conserva a edição de decimal pt-BR com vírgula, colagem, seleção, navegação por teclado e os valores textuais aceitos pelo componente.

## Preservação

A alteração não toca nos callbacks de digitação/blur, debounce, fila serial de autosave, atualização local, validação, normalização ou payload. Não modifica filtros, escopo por unidade, permission gates, aprovação, retificação, relatórios, exportações ou estrutura do banco.

## Testes

Foram adicionados testes ao componente compartilhado para conferir:
1. inputMode=decimal opcional e atributo type=text preservado;
2. aceitação da vírgula decimal durante edição;
3. manutenção de inputMode=text nos demais consumidores por padrão.

O teste foi incluído, mas sua execução em Vitest não foi realizada neste ambiente conectado; não é declarada como executada.
