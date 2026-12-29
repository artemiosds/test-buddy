# Modernização — Fase 24

Base: `dba3820fd17336eaea9482c4b2367897a484c342` · branch `main`.

## Objetivo

Reduzir a altura e a fragmentação visual da Gestão de Frequências, reunindo contexto e navegação na mesma área de trabalho.

## Entregas

- Competência e unidade continuam no painel principal de contexto.
- Os quatro acessos de área (Visão geral, Efetivos, Contratados e consulta de profissionais quando permitida) foram incorporados ao mesmo painel, em uma faixa separada por divisória.
- Na Visão geral, busca de unidade, tipo de folha, triagem por situação (todas/com folhas/sem folhas/com pendências), contagem e limpeza de filtros foram reunidas em uma única barra de filtros; foi removido o cartão separado de triagem.
- No celular, os acessos ficam em grade compacta de duas colunas; em telas maiores, organizam-se em linha flexível.
- O componente ainda oferece o modo independente para páginas que o utilizam fora do contexto central.
- O teste mantém cobertura para o modo integrado e independente, além das proteções existentes na troca de aba e competência durante o autosave.

## Preservação

Os destinos e parâmetros de navegação permanecem os mesmos, assim como o filtro de permissão `profissional.visualizar`, o escopo de unidade, os filtros de setor e os bloqueios de navegação quando há gravação pendente. Nenhuma consulta, regra de negócio, aprovação, autosave, dado, tabela, migration, RPC, trigger, RLS ou workflow foi alterado.

## Validação

Os arquivos e o diff foram revisados estaticamente. Os testes existentes foram preservados e três casos foram acrescentados: apresentação integrada, apresentação independente e ocultação da consulta de profissionais quando a permissão correspondente está ausente. Os filtros de triagem continuam usando a mesma função de correspondência e os mesmos contadores; somente a disposição visual foi consolidada. Não declaro build ou suíte Vitest executada nesta etapa.
