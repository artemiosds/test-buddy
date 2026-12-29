# Fase 51 — Acompanhamento claro do autosalvamento

## Objetivo
Deixar explícitos os estados reais do autosave e a condição de conexão nas folhas de Efetivos e Contratados, sem criar outro mecanismo de persistência.

## Entrega
- Diferenciar visual e semanticamente fila pendente, gravação em andamento, confirmação pelo servidor e falha.
- Informar indisponibilidade de conexão sem mascarar o estado principal da fila.
- Manter o erro visível offline; a nova tentativa permanece no mesmo controle, porém desabilitada até a reconexão.
- Reativar o retry automaticamente quando o navegador emitir o evento online.
- Manter o estado ocioso sem badge, evitando afirmar que houve uma gravação nesta sessão.

## Proteções
- O componente continua consumindo somente AutosaveStatus fornecido por useAutosaveFolha.
- Nenhuma mudança no hook, debounce de 300 ms, fila serial, snapshots, retry, flush, discardPending, persistência ou respostas do servidor.
- Nenhuma alteração nos fluxos de Efetivos/Contratados, nos botões Salvar/Enviar, nos payloads, consultas, permissões, escopo, contingência ou aprovações.
- Sem migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Verificação
- Criados testes para idle, pending online/offline, saving offline, saved, erro offline com retry bloqueado/liberado após reconexão e ausência de callback.
- A execução do Vitest focado permanece pendente até haver runtime/dependências do projeto disponíveis.
