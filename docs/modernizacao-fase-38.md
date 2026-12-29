# Modernização — Fase 38: Histórico e Regras Financeiras por Competência

Base de código: branch `main`, após a homologação da Fase 37.

## Objetivo

Tornar consultáveis, dentro de Configuração Municipal → Folha financeira, as versões financeiras já registradas pelo sistema e a trilha das alterações confirmadas. A entrega é complementar e somente de leitura: não altera a forma como as regras são calculadas, salvas, aprovadas ou aplicadas.

## Auditoria da implementação existente

A auditoria confirmou que o mecanismo de persistência já existe e deve ser reutilizado:

- `folha_financeira_snapshots` guarda os parâmetros e os dados salariais capturados na aprovação de cada folha.
- O trigger `trg_ff_snapshot_efetivos` / `trg_ff_snapshot_contratados` registra o snapshot quando o status passa para `aprovada`.
- Na reaprovação, a versão anterior é marcada como inativa e permanece armazenada; uma nova versão é registrada. O conteúdo histórico é protegido contra alteração e exclusão.
- O trigger `trg_ff_auditar_config` grava no `audit_log` alterações confirmadas de `municipio_config.parametros.financeiro`.
- O trigger `trg_ff_auditar_nivel_cargo` registra mudanças de nível dos cargos; a RPC `ff_sincronizar_salarios` registra as sincronizações salariais.

Portanto, o momento de captura das regras permanece o que já está implementado: **na aprovação da folha**, não no encerramento da competência. Nenhum novo evento de captura foi criado.

## Entrega implementada nesta fase

- Nova aba **Histórico** na seção Folha financeira.
- Consulta paginada incremental dos snapshots, mostrando competência, unidade, setor, tipo de folha, data de aprovação e situação da versão (vigente/substituída).
- Detalhe somente de leitura dos parâmetros financeiros congelados, com resumo legível e conteúdo integral do objeto `parametros`.
- Detalhe dos dados salariais individuais também congelados em `salarios`: salário-base, cargo e carga semanal por profissional, sem consultar os valores atuais do cadastro.
- Trilha de alterações de parâmetros, níveis de cargo e sincronização salarial, com data, responsável, resumo e comparação dos valores anterior/novo.
- Quando o usuário não tem `auditoria.visualizar`, a trilha detalhada não é consultada nem exibida; os snapshots seguem as regras de leitura já definidas no banco.
- Falhas nas consultas de nomes históricos não ocultam os snapshots; a interface usa identificadores reduzidos como fallback.

## Preservação

- Nenhuma migration, tabela, coluna, trigger, RPC, policy RLS ou permissão foi alterada.
- Nenhum snapshot é criado, editado, reativado ou excluído pela nova interface.
- O evento de snapshot continua sendo a transição da folha para `aprovada`; reaprovação continua preservando a versão anterior.
- `src/lib/folha-financeira.ts`, cálculos, simulador, gravação das configurações, sincronização salarial, fluxo de aprovação e autosave não foram modificados.
- A tela atual de Configuração Municipal e suas abas continuam disponíveis.

## Testes e homologação

Foi adicionado teste unitário para:
- resumo de valores presentes no snapshot sem inventar valores ausentes;
- snapshots vazios;
- rotulagem de eventos da trilha;
- resumo de parâmetros alterados e de sincronização salarial;
- leitura e apresentação dos salários individuais congelados, sem recorrer ao cadastro atual.

**Homologação técnica final ainda pendente:** executar TypeScript estrito, Vitest global e focado, build de produção e prévia HTTP 200 no ambiente com Bun. A implementação não deve ser considerada homologada até a apresentação desses resultados.
