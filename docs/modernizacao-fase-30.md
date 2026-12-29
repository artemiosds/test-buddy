# Fase 30 — Modernização da Ficha Funcional do Profissional

**Situação:** concluída e homologada pelo operador em 17/12/2026.

## Objetivo

Dar continuidade à consulta de profissionais, modernizando a ficha/cadastro individual aberto pelo atalho “Abrir cadastro completo” do Dossiê Funcional. O foco inicial é facilitar a leitura e a localização das informações existentes sem redesenhar regras funcionais ou alterar dados.

## Escopo da primeira entrega

- Auditar rota, componentes, abas, consultas, estados de carregamento/erro, ações e permissões da ficha individual.
- Organizar a apresentação em áreas de identificação, vínculo/lotação, dados funcionais e histórico já disponível na tela.
- Melhorar cabeçalho, hierarquia visual, navegação interna, responsividade e estados vazios.
- Preservar todos os campos, ações autorizadas, validações, salvamento, histórico e anexos existentes.
- Manter a experiência leve e compatível com computadores modestos.

## Restrições

- Não alterar schema, tabelas, migrations, RPCs, triggers ou RLS.
- Não mudar consultas, escopo de unidade, permissões, validações funcionais ou regras de gravação sem autorização expressa.
- Não remover ou renomear campos, abas, botões ou documentos existentes.
- Implementar diffs pontuais em `main`, após auditoria dos arquivos responsáveis.
- Não executar GitHub Actions.

## Homologação

Critérios de homologação: testes focados, TypeScript estrito, suíte geral, build/HTTP 200 e revisão operacional. Os resultados são registrados com indicação explícita de sua origem.

## Primeira entrega — ficha individual e navegação

A auditoria identificou 11 abas de conteúdo e ações de histórico condicionadas por `historico.gerenciar`, além de dados financeiros condicionados por `profissional.editar_dados_agili`. A primeira entrega atua somente na apresentação e nos estados da consulta principal:
- Cabeçalho executivo com identidade, vínculo e lotação mais fáceis de localizar.
- Abas com navegação horizontal em telas menores, preservando os 11 destinos.
- Busca explicitamente descrita como filtro da linha do tempo, sem ampliar seu escopo funcional.
- Estado de carregamento, erro com botão de reconsulta e ficha não localizada/indisponível.

Os handlers de criação/remoção de eventos, consultas, exports, filtros e gates de permissão foram preservados. Nenhuma estrutura de banco ou política RLS foi alterada.

### Homologação da primeira entrega — concluída
Auditoria operacional informada pelo proprietário:
- TypeScript estrito (`tsc --noEmit`): zero erros.
- Testes focados: 2/2 aprovados em `profissional-header.test.tsx`.
- Suíte geral Vitest: 531 testes aprovados (94 arquivos verdes).
- Build/servidor: HTTP 200, sem erros de rotas.
- Preservação: 11 abas, ações, dados e documentos; permissões `historico.gerenciar` e `profissional.editar_dados_agili`; nenhuma alteração em banco, RLS, triggers ou RPCs.

Os resultados acima são registrados conforme a auditoria operacional do proprietário e não foram reexecutados neste ambiente.

### Segunda entrega — organização interna das abas
- Cabeçalhos de seção consistentes nas 11 abas com títulos e descrições contextuais.
- Campos cadastrais apresentados em blocos com rótulos, valores e melhor leitura em telas menores.
- Cards de identificação e histórico com superfícies e hierarquia visual padronizadas.
- Valores nulos/vazios continuam representados por traço; valores numéricos iguais a zero são preservados visualmente.
- Consultas, salvamento, remoção de eventos, exportação, gates de permissão, dados e documentos permanecem inalterados por escopo desta entrega.

### Homologação da segunda entrega — concluída
Auditoria operacional informada pelo proprietário:
- Testes focados em `src/components/profissionais/dossie/profissional-header.test.tsx`: 3/3 aprovados, incluindo cabeçalho funcional, navegação responsiva e cabeçalho interno das seções (`DossieSectionHeader`).
- Suíte geral Vitest: 532 testes aprovados em 94 arquivos.
- TypeScript estrito (`tsc --noEmit`): zero erros.
- Build e servidor preview: HTTP 200, com compilação limpa.
- Preservação confirmada: 11 abas ativas, consultas, exportações, documentos, eventos e permissões institucionais `historico.gerenciar` e `profissional.editar_dados_agili`.
- Nenhuma alteração em banco de dados, migrations, RPCs, triggers ou políticas RLS.

Os resultados acima foram fornecidos pelo proprietário como auditoria do ambiente operacional; não foram reexecutados neste ambiente.

### Encerramento da Fase 30 — 17/12/2026
As duas entregas previstas foram concluídas e homologadas. A fase é encerrada sem uma terceira entrega artificial: o objetivo de modernizar a apresentação da ficha funcional e a organização interna das abas foi atendido, mantendo dados, consultas, ações e permissões existentes. Qualquer ampliação funcional ou mudança de regras deve ser tratada em fase própria, com escopo e autorização específicos.
