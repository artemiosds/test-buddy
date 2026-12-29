# Modernização — Fase 23

Base: `044be732a7240456c975f90a41b38073c3e85f93` · branch `main`.

## Objetivo

Eliminar a duplicidade entre a busca inline do menu lateral e a janela de busca rápida, mantendo uma única experiência de localização de funcionalidades.

## Entregas

- O menu passa a exibir apenas um campo de busca, que filtra os grupos autorizados e os acessos rápidos da Fase 22.
- A janela/modal de busca duplicada foi removida; o atalho `Ctrl + K` e `⌘ + K` foca e seleciona o texto do campo único.
- Em desktop, o atalho expande a barra lateral quando recolhida; em telas móveis, abre o menu antes de focar o campo.
- O campo mantém rótulo acessível, indicação visível de `Ctrl / ⌘ K`, busca sem acentos e acesso às funcionalidades de cada perfil conforme o filtro atual de permissões.
- Favoritos e acessos recentes permanecem disponíveis.

## Preservação

Nenhuma permissão, rota, consulta, regra de negócio, tabela, migration, RPC, trigger, RLS, autosave, aprovação, tramitação ou workflow foi alterado. O filtro `canSee` continua sendo aplicado antes de montar os itens pesquisáveis.

## Validação

Foi atualizada a cobertura unitária do hook para confirmar o encaminhamento de `Ctrl + K`, a remoção do listener no unmount e a não interceptação de combinações com Alt/composição de texto. A verificação nesta etapa foi estática; não declaro build ou suíte executada.
