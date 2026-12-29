# Modernização — bloco 2 (fases 4, 5 e 6)

Referência de partida: `3ff6579fe6b5628fb47824e614a4877017910637`, main de `artemiosds/gestaosaude-sms`.

## Fase 4 — proteção dos lançamentos

- A fila serial e o debounce de 300 ms foram mantidos.
- O indicador distingue alterações aguardando salvamento, requisição em curso,
  confirmação e falha; informa desconexão quando há gravação pendente.
- A fila não confirma sucesso quando a edição é bloqueada com trabalho pendente.
- Na volta da conexão, uma fila pendente pode tentar novamente sem criar gravações concorrentes.
- A troca de abas utiliza navegação do roteador: o blocker existente aguarda o
  flush e mantém a página quando o usuário decide permanecer após uma falha.
- O cache local de recuperação, as validações do servidor e o salvamento no blur
  de Contratados permanecem. Não foi criada uma segunda fila de escrita.

Limites: este bloco não altera o contrato de concorrência entre sessões nem o
schema das linhas. Uma garantia transacional entre dois usuários permanece uma
análise específica, conforme a auditoria prévia. Cache local depende do navegador;
não é garantia de trabalho offline completo ou de recuperação após qualquer falha.

## Fase 5 — Gestão de Frequências

- A rota `/frequencias` contém Visão geral, Efetivos, Contratados e Consultar profissionais.
- As duas grades existentes são carregadas sob demanda; handlers, queries,
  cálculos, aprovações, anexos, modais e exportações das folhas foram preservados.
- Competência, unidade e seleção múltipla de setores acompanham a troca de abas.
- As rotas antigas `/frequencia/efetivos` e `/frequencia/contratados` continuam funcionando.
- A Visão geral mantém a listagem, criação explícita e acesso ao detalhamento,
  acrescentando filtro de unidade e navegação integrada.
- Consulta de profissionais é somente leitura, paginada em 25 registros,
  com busca por nome/matrícula/CPF, dados do cadastro atual e status dos
  lançamentos na competência/unidade. Usa as permissões atuais e RLS.
- A consulta abre a folha ou o cadastro completo para histórico e documentos;
  não cria linhas de frequência como efeito da consulta.
- A lista representa o cadastro atual, não substitui o histórico de lotação.

## Fase 6 — ergonomia e preenchimento em lote

- Modo compacto opcional nas duas grades, sem alterar modelos de impressão.
- Filtro explícito de pendentes de aprovação e contador da visualização.
- Barra de ferramentas visível durante rolagem, mantendo os cabeçalhos da grade.
- Em telas pequenas, o bloco de colunas fixas não cobre toda a largura disponível.
- Colagens em lote apresentam prévia antes de aplicar, com limite de 5.000 células
  por operação para manter a conferência e o uso de memória controlados.
- Linhas bloqueadas e células fora da seleção são ignoradas na prévia.
- Na confirmação, competência/unidade/setores, permissões e valores originais
  são verificados novamente. Um conflito invalida o lote inteiro, sem aplicação parcial.
- A normalização numérica é a mesma já utilizada pela grade; a confirmação usa
  o checkpoint e a fila existentes. Cancelar a prévia não grava dados.
- Como os demais filtros da folha, o filtro de pendentes compõe a visualização
  utilizada pelas exportações que já seguem os itens visíveis.

## Preservação

Não há migration, alteração de tabela, trigger, RPC, RLS ou configuração do banco.
Não há alteração nos arquivos de backend de gravação/envio/aprovação, nos cálculos
financeiros ou geradores de PDF/Excel. As permissões do Master, Gestor e Diretor
continuam sendo avaliadas pelos controles atuais.

## Verificação

- 50 testes selecionados de paste, contexto, autosave, contingência, edição,
  prazo e status: aprovados.
- 2 testes de integração com o roteador: aprovados (falha de flush e gravação em voo).
- Suíte completa: 354 testes aprovados e 5 falhas, exatamente as mesmas da base
  do bloco anterior: três timeouts em `use-permissions.test.tsx` e duas expectativas
  de importação HMO/HMSDS em `import-templates.test.ts`.
- Nenhum teste utilizou gravação no banco real.
- Compilação de produção e `tsc --noEmit`: aprovados.
- A conferência da versão gravada e sincronização do preview são verificadas
  após o commit. A homologação operacional completa por
  perfil continua necessária; a suíte não autoriza afirmar risco zero.

Próximo bloco: fases 7–9 (modais, Central de Aprovações, pendências/retificações).
