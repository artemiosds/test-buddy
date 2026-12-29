# Fase 34 — Modal Inteligente de Lançamento

**Situação:** em andamento — primeira entrega incremental registrada.  
**Escopo desta entrega:** modal já existente em Efetivos e Contratados; nenhuma reconstrução das páginas.

## Auditoria da base

A base já possuía `ProfissionalEdicaoModal`, edição dos campos da folha, justificativa/observações, acesso ao cadastro/histórico, anexos da linha, navegação Anterior/Próximo e o hook `useConfirmedNavigation`. Esse hook já aguarda o `flush()` serial antes de resolver a próxima pessoa na lista filtrada. Quando a persistência falha, a pessoa atual é mantida.

Por isso, a fase reaproveita esse fluxo em vez de introduzir um segundo modal, uma segunda fila ou outro mecanismo de salvamento.

## Entrega incremental

- A janela apresenta a posição operacional: `Servidor 01 — Profissional 1 de 17`, com contador derivado da lista atualmente filtrada.
- A navegação dentro do modal é identificada corretamente como fila de profissionais; a fila da Central de Aprovações continua usando seus rótulos de folhas por padrão.
- O botão `Salvar e próximo` continua mantendo o modal aberto, aguardando o flush da fila serial antes de trocar para o próximo profissional.
- Os campos editáveis do modal agora chamam a atualização local e agendam o debounce padrão de 300 ms, em vez de disparar `saveNow()` a cada tecla.
- `Salvar Alterações` continua usando a mutation manual já existente, que aguarda a confirmação da mesma fila antes de fechar.
- Observações continuam usando o caminho de texto já existente; mudança de situação funcional mantém sua confirmação específica.
- Anexos da linha e link para histórico/documentos do cadastro continuam presentes.

## Invariantes preservadas

- Sem alterações de schema, migrations, RPCs, triggers ou políticas RLS.
- Sem mudanças nas regras de perfil, escopo, prazo, aprovação/retificação ou edição administrativa de folha aprovada.
- Sem mudanças em cálculos, payloads, exportações ou funções de backend.
- Sem nova fila: grade e modal reutilizam `useAutosaveFolha`, debounce de 300 ms, contingência e a mesma fila serial.

## Testes adicionados/abrangidos

- Teste de apresentação de posição e rótulo para fila de profissionais.
- Testes já existentes em `use-confirmed-navigation.test.tsx` cobrem: falha de flush mantém a pessoa atual, destino usa a lista mais recente, bloqueia avanço duplicado e não troca uma seleção feita durante a gravação.
- Teste de `ReviewNavigation` da Central de Aprovações mantém o rótulo padrão de folha.
- Teste de componente adicionado em `src/components/shared/gerencial/index.test.tsx` para fechamento por botão/Escape/clique externo, resultado negativo do flush, rejeição e bloqueio de tentativas duplicadas; execução ainda pendente.

## Estado de conclusão da Fase 34

**Implementação funcional concluída; homologação técnica e operacional pendente.**

Entregas implementadas:
- Modal sequencial em Efetivos e Contratados, com posição do profissional e lista filtrada.
- Navegação Anterior/Próximo e ação Salvar e próximo, aguardando a confirmação da fila serial.
- Debounce de 300 ms compartilhado entre grade e modal.
- Fechamento por botão, Escape ou clique externo protegido por `flush()`; falha mantém o modal aberto.
- Anexos na janela e consulta contextual ao Dossiê Funcional, sujeita à permissão `profissional.visualizar`.

Critérios que ainda precisam de evidência de execução:
1. TypeScript estrito sem erros.
2. Testes focados de navegação, modal e autosave aprovados.
3. Build de produção aprovado.
4. Sessão autorizada de Diretor/Gestor validando edição, salvar e próximo, retorno, falha offline, fechamento após digitar, anexos, histórico e bloqueio de linhas não editáveis.

Não marcar a fase como 100% homologada até todos os critérios acima serem comprovados.


## Complemento — fechamento seguro e histórico contextual

- O modal aguarda `autosaveRef.current.flush()` antes de fechar pelo botão, Escape ou clique externo. Se a gravação não for confirmada, permanece aberto e informa o operador.
- O atalho `Consultar histórico` abre o Dossiê Funcional consolidado sem desmontar a janela de edição.
- O Dossiê reutiliza a consulta somente leitura já existente, sujeita ao RLS, e só aparece para quem tem `profissional.visualizar`. Os anexos da linha continuam na janela principal.
- O painel de histórico fecha automaticamente quando a seleção de profissional muda.
- A implementação funcional está concluída; homologação TypeScript, testes, build e sessão autenticada continuam como critérios para declarar a fase tecnicamente homologada.

