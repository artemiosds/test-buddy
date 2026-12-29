# Modernização — Fase 22

Base: `7adf1408a80b456a0791639b77389f710333bb24` · branch `main`.

## Objetivo

Reduzir o esforço para localizar ferramentas sem aumentar a quantidade de itens permanentes no menu lateral.

## Entregas

- A busca inline do menu passa a localizar também as rotas de acesso rápido que foram deliberadamente retiradas da navegação principal para manter o menu compacto.
- Os resultados aparecem em uma seção separada, somente durante a pesquisa; o menu normal permanece enxuto.
- Os resultados continuam sujeitos ao mesmo filtro `canSee` e às permissões já existentes.
- É possível favoritar um resultado sem abrir a página.
- A correspondência de texto foi centralizada e testada para acentos, caixa, grupo e consulta vazia.

## Preservação

Nenhuma rota foi criada ou removida. Não houve alteração de permissões, regras de negócio, consultas, banco de dados, migrações, RLS, workflows, autosave, aprovações ou tramitação. As rotas continuam fora da lista fixa de grupos do menu; ficam localizáveis pela pesquisa e também podem aparecer nos favoritos ou acessos recentes já existentes.

## Validação

Foram feitas verificações estáticas dos trechos alterados e adicionados testes unitários para a função de correspondência. Não foi executada uma sessão autenticada nem declarado build/teste completo nesta etapa.
