# Modernização — Fase 20

Repositório: `artemiosds/gestaosaude-sms`  
Base auditada: `6535ccc86a450e104b91771e39bb104b776211da` (branch `main`).

## Objetivo

Consolidar a apresentação e o comportamento acessível dos indicadores (KPI), mantendo um único componente visual compartilhado e preservando os filtros e destinos já existentes.

## Entregas

- A faixa superior e o brilho decorativo acompanham a semântica do indicador: informativo, sucesso, atenção, perigo, primário, roxo ou neutro. Quando há um estado semântico do valor, ele prevalece sobre a cor padrão do ícone.
- Indicadores usados como filtros exibem estado selecionado de forma visível e via `aria-pressed`. Cartões que apenas abrem detalhes não recebem semântica de alternância.
- Cartões com ação são acessíveis por foco e teclado; indicadores informativos permanecem fora da ordem de tabulação.
- Cliques e teclas de controles internos — links, botões, campos, controles com papéis ARIA e áreas editáveis — não acionam a ação do cartão que os contém.
- Transições ficam limitadas a propriedades visuais e respeitam `prefers-reduced-motion`; não foi adicionada animação pesada.
- A auditoria dos adaptadores locais de Pendências e Saúde e dos indicadores de HSM/Piso confirmou que delegam ao componente compartilhado. Não foi necessário duplicar nem reescrever seus painéis.

## Proteção de fluxo

O componente KPI só recebe dados prontos e não faz consultas ou gravações. Os valores, filtros, navegação, mutations, autorizações por perfil/unidade e regras de negócio dos módulos consumidores não foram modificados nesta fase.

Não houve alteração de tabela, coluna, migration, RPC, trigger, RLS, enum ou dado de produção. Nenhuma aprovação, envio, importação ou operação real foi executada. Não houve deploy.

## Testes e CI

- Testes do componente cobrem cores semânticas, seleção acessível, indicadores somente informativos, estado `aria-pressed` e isolamento de controles internos.
- O teste do componente KPI foi incluído também na etapa rápida de regressões críticas do workflow, além de continuar na suíte completa.
- Antes deste complemento, o CI do HEAD auditado concluiu com sucesso: 492 testes em 85 arquivos, build de produção e TypeScript. Execução: https://github.com/artemiosds/gestaosaude-sms/actions/runs/49601330755.
- O commit de complemento dispara uma nova execução do mesmo workflow; o resultado deve ser conferido antes de declarar a validação desta revisão como concluída.

## Limite de homologação

Os testes são automatizados e não substituem uma conferência visual autenticada nos perfis Master, Gestor e Diretor, em desktop e celular. Esta etapa de homologação operacional não foi declarada como realizada.
