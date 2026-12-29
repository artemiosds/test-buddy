# Modernização — Fase 25 (concluída no código)

Base: `e4f79eac773d1e65c174568a4740df4d590f51f8` · branch `main`.

## Objetivo

Simplificar a operação diária das folhas de Efetivos e Contratados, aproximando filtros, ferramentas de visualização e ações de exportação sem alterar os fluxos de negócio.

## Entregas

- Os filtros de situação funcional foram reunidos ao painel principal de filtros nas duas telas.
- Em Contratados, os filtros cadastrais de pendência (conta bancária, cargo, lotação, matrícula e CPF) também foram aproximados dos filtros principais.
- As telas mostram a quantidade de filtros ativos e o número de resultados apresentados.
- O comando **Limpar filtros** restaura busca, cargo, função, setor, situação funcional, pendências cadastrais (Contratados) e a opção de ocultar linhas aprovadas.
- A limpeza do filtro de setor usa `trocarContextoComFlush`: se houver edição pendente, o fluxo de salvamento existente é executado antes da mudança de contexto.
- A opção de PDF Oficial compacto passou para o mesmo painel das ferramentas da grade, junto da compactação visual e do filtro de linhas aprovadas.
- Em Efetivos, PDF Oficial e Excel Oficial foram reunidos em um único menu **Exportar**. Os dois continuam disponíveis somente quando competência e unidade estão selecionadas, como antes.
- Em Contratados, os quatro formatos de exportação foram agrupados em um único menu; os formatos oficiais continuam bloqueados até a aprovação, e os modelos Gestão-SMS mantêm sua disponibilidade anterior.
- Foi acrescentada cobertura de componente para os três controles reunidos e para o contador de profissionais.

## Preservação

Não foram alteradas consultas de folha, payloads de gravação, estrutura do banco, migrações, RPCs, triggers, RLS, regras de permissão, regras de aprovação/devolução/retificação ou lógica dos exportadores. A mudança de setor continua protegida pelo mecanismo de flush já existente. Nenhum workflow foi modificado.

## Validação Concluída

- O teste de componentes da Fase 25, `src/components/frequencias/frequency-grid-tools.test.tsx`, foi executado e aprovado: **2/2 testes**.
- A suíte geral do projeto foi executada e aprovada: **506 testes**.
- A falha de tipagem estrita TS18046 na Edge Function `supabase/functions/notificar-aviso-mural/index.ts` foi corrigida nos dois blocos `catch`, tratando `err` como `unknown` e convertendo a mensagem com `err instanceof Error ? err.message : String(err)`.
- A correção limita-se ao tratamento e à serialização da mensagem de erro; não altera o comportamento funcional da notificação.
- Permanecem preservados os filtros, exportações, bloqueios, flush/autosave, consultas, payloads, estrutura do banco, migrações, RPCs, triggers, RLS, permissões e fluxos de aprovação/devolução/retificação.
- A documentação foi atualizada para refletir os resultados de testes informados na auditoria de execução e a correção de compilação.

**Conclusão:** a Fase 25 está formalmente encerrada. As alterações foram limitadas à correção de tipagem da Edge Function e ao registro documental da validação, sem mudanças nas regras de negócio ou nos fluxos das folhas de frequência.
