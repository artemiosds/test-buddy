# Fase 35 — Central de Aprovações Inteligente

**Situação:** primeira entrega funcional implementada; fase em andamento até homologação completa.  
**Base:** Central atual, handlers de decisão individual e fluxo seguro de sequência por confirmação.

## Auditoria da base

A rota `/aprovacoes` já possuía:
- Controle de acesso por `frequencia.aprovar` e capacidades separadas para analisar, aprovar, rejeitar e reabrir.
- Resumo da competência, listagem por unidade/tabela, agrupamento por unidade e filtros por unidade, vínculo, situação e período.
- Consolidação de folhas gerais/setoriais com proteção contra duplicidades e conjuntos sobrepostos.
- Confirmação individual antes de registrar cada decisão e ação `Confirmar e abrir próxima`, que escolhe somente a próxima folha pendente dentro da lista filtrada.
- Análise detalhada por linha, fila serial de patches, controle de concorrência, anexos, trilha de auditoria e regras de alçada Master/Gestor.

## Entrega 1

- Adicionado filtro setorial persistido na URL. Ao escolher um setor, a listagem mostra a folha física daquele setor e não a apresentação consolidada geral.
- A lista de setores é derivada das folhas da competência e do escopo já carregados; não consulta setores fora das unidades autorizadas. Ao trocar a unidade, a competência ou limpar a busca sem resultados, o setor anterior é limpo para evitar filtro residual.
- As consultas da pré-conferência usam paginação completa do Supabase para não truncar os totais em unidades com grande volume de profissionais.
- Adicionada pré-conferência somente leitura ao diálogo de aprovação, usando os lançamentos persistidos nas duas tabelas de linha.
- A pré-conferência mostra profissionais, dias trabalhados, faltas, atestados, HE 50%, HE 100%, adicional noturno e profissionais com todos os campos de lançamento zerados.
- Falha de consulta ou ausência de linhas quando o cabeçalho informa profissionais mantém a aprovação bloqueada e oferece nova tentativa.
- A ação sequencial foi explicitada como `Aprovar e abrir próxima folha`; continua registrando uma decisão por vez e abre nova confirmação para o próximo envio pendente.

## Limite financeiro deliberado

As tabelas de submissão consultadas guardam totais de dias, faltas e horas extras, e as tabelas de linha guardam quantidades. Não foi identificado snapshot financeiro imutável ligado a cada submissão nessas estruturas. Por isso, a pré-conferência não calcula valores monetários com tarifas/configurações atuais, para não apresentar estimativa que possa divergir da competência ou das memórias financeiras oficiais.

## Invariantes preservadas

- Nenhuma migration, tabela, coluna, RPC, trigger, política RLS ou permissão foi alterada.
- Nenhum handler de aprovação, devolução, rejeição, reabertura ou alçada foi substituído.
- Não há aprovação em lote automática. Cada folha exige confirmação individual.
- Análise detalhada, patches serializados, auditoria, anexos e sincronização permanecem nos componentes existentes.
- Nenhuma regra financeira, `folha-financeira.ts`, snapshot aprovado ou gerador de PDF/Excel foi modificado.

## Testes adicionados

- Testes puros para totais em pt-BR, campos alternativos de Contratados, linhas zeradas, marcadores textuais como “Férias” e ausência de mutação.
- Regra de liberação da aprovação extraída para função pura e coberta para carregamento, erro, atualização em andamento, retorno vazio incompatível, zero esperado e ações que não são aprovação; execução ainda pendente.
- Indicador de Faltas alinhado ao sincronizador oficial: Efetivos soma justificadas + injustificadas; Contratados usa `dias_falta`. Teste de regressão incluído; execução ainda pendente.
- Teste de interface para seleção de setor e emissão do patch do filtro.
- Homologação técnica e operacional (TypeScript, Vitest, build e sessão autenticada de Master/Gestor) permanece pendente.
