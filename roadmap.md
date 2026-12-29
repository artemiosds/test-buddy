# Roadmap

## Recuperação opcional das folhas — implementação concluída
- [x] Cópia local integrada em Efetivos e Contratados, isolada por usuário, tipo, competência, unidade e setores, sem enviar dados à nuvem.
- [x] Banner de recuperação com Restaurar/Descartar; restauração compara valor-base/valor atual, mantém linhas alteradas por terceiros, não recria linhas ausentes e revalida editabilidade. A restauração usa a fila serial de autosave já existente.
- [x] Testes do cache e do hook cobrem isolamento do contexto, cópia após desmontagem, conflito, linha bloqueada/removida, falha de armazenamento, descarte e limpeza somente após confirmação do servidor.
- [ ] Homologar recuperação em sessão real por perfil Master/Gestor/Diretor — depende de sessão autenticada disponível; testes automatizados não substituem essa conferência.

## Correção dos erros de compilação — solicitação atual
- [x] Corrigir navegação para Aprovações, tipagem da extração do Piso, contagem de pendências e unidades das notificações, sem alterar regras ou dados.
- [x] Compilação automática OK; 49 testes relacionados aprovados. Suíte completa: 317 aprovados e as mesmas 5 falhas preexistentes (3 timeouts de permissões e 2 divergências HMO/HMSDS); não alteradas neste escopo.
- [ ] Conferir Central de Comando → Aprovações e leitura do Piso com conta real — bloqueado: Supabase externo sem sessão autenticada disponível para automação.

## Valores por hora — solicitação atual
- [x] Trocar os três controles gerais e por nível por R$/hora e aplicar ao motor e simulador, preservando snapshots antigos.
- [x] Testar valores informados, herança, zero explícito e compatibilidade histórica (29 testes de cálculo aprovados).
- [ ] Salvar e reabrir as tarifas com a conta real — bloqueado: Supabase externo sem sessão autenticada disponível para automação; nenhum valor municipal foi inventado ou gravado.

## Estabilidade e desempenho — solicitação atual
- [x] Reduzir atualizações repetidas de tela e Realtime sem mudar persistência, permissões ou tramitação.
- [x] Verificar hipóteses de lentidão em sessão, manutenção e PDFs; corrigir confirmações repetidas de sessão e adiar carregamento do gerador ABNT; manutenção intacta (loop não confirmado).
- [x] Rodar testes de regressão: 33 testes relacionados aprovados; abertura no navegador sem erros e compilação automática OK. Três testes antigos de use-permissions falham por timeout também isoladamente; regras de permissão não foram alteradas.
- [ ] Confirmar edição, salvamento e releitura nas folhas com conta real — bloqueado: Supabase externo sem sessão autenticada disponível para automação.

## Concluído
- [x] Configuração Municipal organizada em abas horizontais temáticas, com campos preservados e botão Salvar no topo
- [x] Tabela 6-B de setores sem coluna Coordenador (tela + PDF/Word)
- [x] Relatório Geral Inteligente: números sem R$ indevido, assinatura só no fechamento, fechamento oficial + fé pública, cargos consolidados, atalhos nos dois painéis de IA
- [x] PDF oficial de efetivos: faixa exclusiva para assinaturas/validação/rodapé, “-” em campos sem dados e fonte ampliada
- [x] PDF oficial de contratados: faixa exclusiva para assinaturas/validação/rodapé, “-” em campos sem dados e fonte ampliada
- [x] Status e situação funcional: exibir `falta_pad` somente como “Falta informada ao RH” em todo o fluxo
- [x] PDFs Oficial e Gestão-SMS: padrão completo do carimbo restaurado (imagem, traço, nome e cargo), com validação em faixa separada
- [x] Carimbos em todas as folhas: nome e cargo com linhas dinâmicas, sem sobreposição em nomes extensos
- [x] QR das assinaturas: consulta pública mínima, endereço oficial estável e conferência local do PDF por SHA-256

## Pendente
- [x] Corrigir regras de gravação do código hierárquico em Unidades e Setores e detectar gravações bloqueadas (6 testes e 3 verificações SQL aprovados)
- [ ] Conferir salvar/reabrir código hierárquico com a conta do usuário — bloqueado: conexão Supabase externa sem sessão de teste disponível
- [x] Envio consolidado por unidade para Efetivos/Contratados, agrupamento e ações conjuntas em Aprovações — confirmado no código: envio seleciona apenas folhas pendentes, usa claim por status, decisões em conjunto revalidam o grupo completo e registram histórico/evento por folha física; testes em `src/lib/aprovacao-conjunto.test.ts`. Confirmação visual agora informa profissionais, setores e folhas, sem chamar profissionais de linhas.
- [x] Auditoria somente leitura do caso de Outubro/2026 da Vigilância Sanitária: registrada em `docs/auditoria-vigilancia-sanitaria-2026-10.md`; foram identificados cabeçalhos setoriais em rascunho com linhas aprovadas, cabeçalho aprovado sem carimbo completo, Geral aprovado com duas linhas pendentes e dois profissionais repetidos entre Geral/Diretoria. Nenhum dado foi alterado.
- [ ] Reconciliação histórica da Vigilância Sanitária 10/2026: pendente de autorização explícita para qualquer UPDATE/reabertura. Preservar folhas Geral/Setor e não excluir os dois pares duplicados sem regra operacional confirmada.
- [x] Alinhar filtros/contagem de ativos dos painéis de Relatórios (Visão Geral do Sistema, Dashboard Executivo Secretaria, Sala de Situação, Dashboard Executivo RH, Situação Funcional, Centro de Controle da Força de Trabalho, Quadro de Lotação, Distribuição por Setor) à regra de `src/lib/situacao-funcional.ts` usada em Profissionais e Geral Cargos — corrigidos fallback de `situacao_funcional` vazio, expansão do filtro Ativos, contagem de disposição/exoneração e cobertura por setor baseada em vínculos ativos; regressões em `situacao-funcional.test.ts` e `kpis-forca-trabalho.test.ts`.
- [x] Folha financeira: regras na Configuração, salário por cargo, projeção nos Dados Salariais e evolução na ficha do profissional
- [x] Folha financeira (etapas 1–3): sub-abas Visão geral/Salários e cargos/Regras/Tributos/Simulador, filtros, valores herdados, aviso de não salvo, nível do cargo salvo junto, validação, sincronização com prévia (12 testes)
- [x] Folha financeira etapa 4: snapshots imutáveis das regras e dados salariais por folha, gravados pelo trigger na transição para aprovada; reaprovação preserva a versão anterior como inativa e registra uma nova (migrations 20261020180715 e 20261020183533).
- [x] Folha financeira etapa 5: auditoria das alterações financeiras já implementada por triggers em audit_log (parâmetros gerais, nível do cargo e sincronização salarial); a Fase 38 adiciona a consulta especializada.


## Fase 28 — Consolidação visual e operacional da Gestão de Frequências
- [x] Navegação responsiva dos módulos com estado ativo e descrições curtas.
- [x] Atalhos para Aprovações e Pendências institucionais com gates originais de permissão e contexto de URL preservado.
- [x] Testes de navegação cobrindo permissão, filtros de destino e visão global.
- [x] Contexto compartilhado competência/unidade destacado e espaçamento vertical otimizado.
- [x] Indicadores de retificação alinhados ao componente institucional KpiCard, preservando os mesmos valores.
- [x] Barra das duas grades compactada, com controles/contador preservados e ajuda de teclado recolhida por padrão.
- [x] Disparos automáticos do GitHub Actions suspensos por decisão do proprietário.
- [ ] Homologação integral de Vitest, TypeScript e build por ambiente alternativo; não declarar concluída antes da execução real.


### Fase 28 — Segunda entrega: telas de lançamento e conferência
- [x] Cabeçalhos, filtros, resumo operacional e conferência cadastral modernizados.
- [x] Resumo dias/faltas/atestados padronizado com leitura responsiva e tema.
- [x] Zebra/hover da grade adaptáveis ao tema claro/escuro.
- [x] Destaque integral das linhas rejeitadas e com apontamento.
- [ ] Homologar testes, TypeScript e build desta segunda entrega por ambiente alternativo, sem Actions.


### Fase 28 — Terceira entrega: cabeçalhos e estados da grade
- [x] Cabeçalhos de Efetivos e Contratados padronizados com tokens do tema claro/escuro e distinção dos campos de lançamento.
- [x] Estados de carregamento e grade vazia unificados, com mensagens compatíveis com filtros e sem cores fixas.
- [x] Mensagens de estado com semântica acessível e respeito a preferência por movimento reduzido.
- [ ] Homologar testes, TypeScript e build desta terceira entrega em ambiente alternativo, sem Actions.


## Fase 28 — homologação final
- [x] Três entregas homologadas no ambiente operacional: 524 testes aprovados, TypeScript estrito com zero erros e build/servidor HTTP 200.
- [x] Preservação de banco, RLS, cálculos, autosave e regras de aprovação confirmada pelo proprietário.
- [x] Fase 28 encerrada em 17/12/2026.

## Fase 29 — Consulta de Profissionais e Dossiê Funcional
- [x] Auditoria inicial da tela `frequency-professionals.tsx`, seus estados, filtros, paginação, dossiê e destinos de navegação.
- [x] Primeira entrega: hierarquia visual da listagem, cabeçalho sticky, ações compactas e paginação com faixa/total de páginas.
- [x] Estados vazios separados de erros de consulta e mensagens orientadas aos filtros.
- [x] Correção de tipagem do mock do React Query para aceitar `data: undefined` (commit `ee4c8bb`).
- [x] Segunda entrega: Dossiê Funcional em modo somente leitura, com identificação, dados cadastrais disponíveis, competência e histórico de Efetivos/Contratados.
- [x] Testes focados: 5/5 aprovados (3 consulta + 2 dossiê), conforme auditoria operacional do proprietário.
- [x] Suíte geral Vitest: 529 testes aprovados, conforme auditoria operacional do proprietário.
- [x] TypeScript estrito (`tsc --noEmit`): zero erros, conforme auditoria operacional do proprietário.
- [x] Build/servidor: HTTP 200 e zero erros de rotas, conforme auditoria operacional do proprietário.
- [x] Preservação confirmada: escopo de unidade, consultas Supabase, RLS e dossiê sem escrita.
- [x] Fase 29 oficialmente homologada e encerrada em 17/12/2026.


## Fase 30 — Modernização da Ficha Funcional do Profissional
- [x] Auditoria da rota `profissionais/$id`, componentes compartilhados do dossiê, abas, consultas e ações condicionadas por permissão.
- [x] Primeira entrega: cabeçalho executivo reorganizado, navegação responsiva das 11 abas, busca da linha do tempo identificada e estados de consulta aprimorados.
- [x] Primeira entrega homologada pelo proprietário: 2/2 testes focados, 531 testes gerais, 94 arquivos verdes, TypeScript estrito com zero erros e build/servidor HTTP 200.
- [x] Segunda entrega: cabeçalhos consistentes nas 11 abas, agrupamento de campos, cartões e histórico com hierarquia visual padronizada.
- [x] Apresentação consistente de campos vazios e preservação explícita de valores numéricos iguais a zero.
- [x] Segunda entrega homologada pelo proprietário: 3/3 testes focados em `profissional-header.test.tsx`, incluindo o novo teste de `DossieSectionHeader`.
- [x] Suíte geral Vitest: 532 testes aprovados em 94 arquivos, conforme auditoria operacional do proprietário.
- [x] TypeScript estrito (`tsc --noEmit`): zero erros; build/servidor preview: HTTP 200, conforme auditoria operacional do proprietário.
- [x] Preservação confirmada pelo proprietário: 11 abas, consultas, exportações, documentos, eventos e permissões `historico.gerenciar` e `profissional.editar_dados_agili`.
- [x] Nenhuma alteração em banco, migrations, RPCs, triggers ou políticas RLS.
- [x] Fase 30 oficialmente homologada e encerrada em 17/12/2026.


## Fase 32 — Modernização da Gestão de Pessoas
- [x] Auditoria inicial do módulo: Dashboard Executivo, Lotação, Situação Funcional e Distribuição por Setor; identificados filtros persistidos em URL, permission gates e `useUnitScope` / `useAnalytics` como infraestrutura compartilhada.
- [x] Invariantes mapeadas: `dashboard.visualizar` no painel executivo; `profissional.visualizar` na situação funcional; escopo Master/unidade, RLS, competência, status, relatórios ABNT e navegação existentes preservados.
- [x] Entrega 1 implementada no Dashboard Executivo: atalhos por âncora para as seções longas, rótulo correto da competência selecionada e estado de erro/retry para alertas.
- [x] Testes unitários adicionados para formatação segura do período (4 casos).
- [x] Entrega 1 homologada pelo proprietário: TypeScript 0 erros; testes focados 4/4; suíte geral 541 aprovados em 97 arquivos; preview HTTP 200; invariantes de permissão, escopo, filtros, KPIs, relatório e banco preservadas.
- [x] Entrega 2 implementada: painel de filtros agrupado no Quadro de Lotação, contador/limpeza de filtros, controles acessíveis, tratamento de erro e carregamento por consulta, visualização responsiva de resultados.
- [x] Situação Funcional modernizada com escopo e base explícitos, feedback de consulta/retry e prevenção de falso zero/vazio em falha inicial.
- [x] Quatro testes focados adicionados para o contador de filtros ativos.
- [x] Entrega 2 homologada pelo proprietário: testes focados 4/4; TypeScript 0 erros; suíte geral 545 aprovados em 98 arquivos; HTTP 200 nas duas rotas; permissões, escopo, cálculos funcionais, exportação e banco/RLS/triggers preservados.
- [x] Auditoria da Entrega 3: identificada sincronização ausente entre o parâmetro URL `activeTab` e as abas Radix (o atalho “Consultar lista informativa” já enviava o parâmetro, mas a aba iniciava sempre em Ranking).
- [x] Entrega 3 implementada: abas controladas pela URL, com normalização segura dos quatro valores existentes; links preservam o filtro de unidade e abrem a aba “Sem Setor”.
- [x] Distribuição por Setor: painel de filtro e indicadores reorganizados; setor explicitamente opcional/informativo; rótulos sem linguagem de irregularidade ou pendência.
- [x] Resiliência da consulta: estado de erro/retry, valores indisponíveis sem dados em cache, conteúdo em cache preservado e relatório PDF bloqueado durante erro.
- [x] Regra A = B + C mantida e apresentada como conferência de consistência, sem alterar os cálculos ou a consulta original.
- [x] Três testes focados adicionados para normalização/sincronização dos valores de aba.
- [x] Entrega 3 homologada pelo proprietário: testes focados 3/3, suíte geral 548 aprovados e servidor/rotas HTTP 200.
- [x] Correção da sintaxe JSX aplicada: fechamento da seção de resumo da cobertura por unidade alterado de `</div>` para `</section>`, corrigindo a divergência reportada como origem dos erros TS17008/TS2657.
- [x] Fase 32 oficialmente encerrada em 17/12/2026. Os resultados de homologação são informados pelo proprietário; o assistente não executou `tsc --noEmit` de forma independente após o patch.

## Fase 31 — Gestão e Cadastro Geral de Profissionais
- [x] Auditoria inicial de `src/routes/_authenticated/profissionais.tsx`, com mapeamento de escopo de unidade, realtime, debounce, filtros, KPIs, permissões, mutations e importação/exportação.
- [x] Entrega 1 implementada: cabeçalho responsivo, cinco KPIs, busca, ordenação, cards/tabela, atalhos e filtros avançados.
- [x] Entrega 1 homologada pelo proprietário: TypeScript estrito zero erros, 4/4 testes focados, 536 testes gerais, HTTP 200 em `/auth` e `/profissionais`, logs de compilação limpos.
- [x] Invariantes da Entrega 1 confirmadas: `useUnitScope()`, `useProfessionalRealtime()`, cinco KPIs server-side exatos, `saveProfissionalComplete`, RPC `arquivar_profissional`, permissões e importações/exportações mantidas.
- [x] Entrega 2 implementada: viewport de tabela com cabeçalho sticky, rolagem horizontal para colunas, zebra suave e ações compactas.
- [x] Erro da consulta principal separado do vazio com nova tentativa; dados anteriores mantidos visíveis em erro de atualização.
- [x] Estado vazio de Cards padronizado; carregamento com skeleton e indicação acessível de ocupado.
- [x] Paginação institucional preservada com opções 25/50/100 e bloqueio durante busca.
- [x] Testes adicionais de tabela sticky/zebra/aria-busy e seletor de tamanho por página.
- [x] Homologação da Entrega 2 informada pelo proprietário: TypeScript 0 erros; testes focados 7/7; suíte geral 539 aprovados; HTTP 200 e logs limpos.
- [x] Auditoria preliminar da Entrega 3: formulário possui três abas reais (Pessoais, Vínculo/Lotação e Profissionais/Conselhos), e não quatro; blocos AGILIBlue, bancário e salarial são condicionais dentro de Vínculo.
- [x] Proteções identificadas para Entrega 3: permissões AGILI/bancária/salarial, schema Zod, react-hook-form, saveProfissionalComplete, upload de foto e payload.
- [x] Entrega 3 implementada: navegação acessível das três abas, cabeçalhos orientativos e acabamento visual dos painéis, foto e blocos condicionais.
- [x] Auditoria operacional informada pelo proprietário: TypeScript estrito 0 erros, preview HTTP 200 e preservação dos 48 campos, chaves das abas, permissões, schema Zod e `saveProfissionalComplete`.
- [x] Ajuste do teste Radix UI no JSDOM aplicado: `fireEvent.mouseDown(tab, { button: 0, ctrlKey: false })` no lugar de `fireEvent.click(tab)`.
- [x] Homologação final informada pelo proprietário: teste focado 2/2; TypeScript 0 erros; suíte geral 537 testes aprovados em 96 arquivos; preview HTTP 200; logs limpos; invariantes de banco, formulário, permissões e mutações preservadas.
- [x] Fase 31 oficialmente concluída e 100% homologada em 17/12/2026, no commit `206ce628`, conforme evidências operacionais fornecidas pelo proprietário.
- [x] Ciclo de RH consolidado: Fase 29 (Consulta/Dossiê), Fase 30 (Ficha Funcional de 11 abas) e Fase 31 (Gestão/Cadastro) concluídas.

## Fase 33 — Modernização Ergonômica da Gestão de Frequências
- [x] Cabeçalho institucional `PageHeader` e card Contexto Compartilhado restaurados, com seletores de Competência/Unidade rotulados, status e indicação de unidade vinculada ao perfil.
- [x] Cards grandes de navegação para Visão geral, Efetivos, Contratados e Consultar profissionais, com ícones, subtítulos, destaque Atual e atalhos institucionais sujeitos às permissões.
- [x] Busca, Cargo, Função, Setor e Situação diretamente visíveis em Efetivos e Contratados; filtros cadastrais próprios de Contratados também ficam abertos.
- [x] KPIs e Status da Unidade em seção aberta.
- [x] Dock flutuante removido; contador, resumo Dias/Faltas/Atestados e inconsistências no fluxo normal abaixo da grade.
- [x] Linha de totais sem sticky vertical; congelamento horizontal limitado a Matrícula e Profissional.
- [x] Autosave, contingência, permissões, escopo, bloqueios, cálculos, geradores oficiais, migrations, RLS, triggers e RPCs preservados.
- [x] Teste de navegação adicionado para os quatro cards grandes, indicação do módulo atual e atalhos institucionais.
- [x] Remover fechamentos `footer` duplicados nas duas grades e corrigir identificação acessível da página atual no breadcrumb.
- [x] Corrigir expectativa do teste de retificações: há uma folha devolvida na amostra, não três; sem alterar o cálculo.
- [x] Compilação automática `build OK` em 18/12/2026 às 11:14:19 UTC; testes de frequências: 26/26 aprovados em 9 arquivos.
- [x] Tela de entrada verificada no navegador sem erros de execução; ambas as URLs de folhas redirecionam corretamente para entrada sem sessão.
- [ ] Conferir visualmente as duas grades e sua rolagem com a conta real — bloqueado: o Supabase gerenciado pelo usuário não fornece sessão para a automação. Nenhum dado foi gravado.

## Fase 34 — Modal Inteligente de Lançamento (concluída e homologada)
- [x] Auditoria e reaproveitamento do modal, campos, anexos, navegação pela lista filtrada e hook de flush serial existentes.
- [x] Identificação da posição do profissional e navegação Anterior/Próximo.
- [x] “Salvar e próximo” aguarda confirmação da fila serial; falha mantém o profissional atual.
- [x] Campos numéricos do modal usam o debounce compartilhado de 300 ms.
- [x] “Salvar Alterações” e fechamento do modal aguardam confirmação; botão Fechar, Escape e clique externo não descartam alterações pendentes.
- [x] Consulta contextual ao Dossiê Funcional dentro da edição, respeitando `profissional.visualizar`; anexos da frequência permanecem disponíveis.
- [x] Teste específico de identificação/sequência adicionado; testes existentes do hook cobrem falhas de persistência, fila e atualização do destino.
- [x] Teste de componente do modal adicionado: fechamento por botão, Escape e clique externo com bloqueio contra descartes acidentais.
- [x] Homologação técnica comprovada no commit `645e2036` em 19/12/2026: `bun x tsc --noEmit` 0 erros; Vitest 594/594 aprovados; preview HTTP 200 e build limpo.
- [ ] Homologação operacional em campo com Diretores/Gestores: fluxo prático diário e validação de anexos.

## Fase 35 — Central de Aprovações Inteligente (concluída e homologada)
- [x] Auditoria da Central: permissões, filtros, consolidação geral/setorial, decisões individuais, conjunto, alçadas, análise por linha, anexos e trilha preservados.
- [x] Filtro setorial persistido na URL; ao selecionar setor, a listagem usa a folha física do setor e não consolida a folha Geral com as folhas irmãs. Ao trocar de unidade, o filtro setorial é reiniciado.
- [x] Pré-conferência somente leitura antes de aprovar: profissionais, dias, faltas, atestados, HE 50%, HE 100%, adicional noturno e profissionais zerados.
- [x] Consulta respeita unidade, competência e tipo, com paginação completa do Supabase; folha setorial isolada fica restrita ao setor selecionado, enquanto a folha consolidada inclui profissionais sem setor cadastrado.
- [x] Falha da consulta ou ausência inesperada de linhas mantém a aprovação bloqueada e oferece nova tentativa.
- [x] “Aprovar e abrir próxima folha” deixa explícito que a decisão seguinte exige nova confirmação; não há aprovação automática em lote.
- [x] Testes adicionados para soma pt-BR, campos de Contratados, linhas zeradas, marcadores textuais e seleção do filtro setorial.
- [x] Regra pura de liberação da aprovação adicionada e testada para carregamento, erro, nova atualização, retorno vazio incompatível e total esperado zero.
- [x] Corrigido total de Faltas na pré-conferência para somar faltas justificadas + injustificadas em Efetivos e usar `dias_falta` em Contratados, alinhado à sincronização oficial.
- [x] `setor` tornado opcional no `searchSchema` de `/aprovacoes` com fallback seguro, restaurando compatibilidade de todos os atalhos e links da aplicação.
- [x] Homologação técnica comprovada no commit `645e2036` em 19/12/2026: `bun x tsc --noEmit` 0 erros; Vitest 594/594 aprovados; suíte de filtros e modal 8/8 aprovados.
- [ ] Homologação operacional com Master/Gestor da Secretaria de Saúde no fechamento do ciclo mensal.
- [ ] Avaliar estimativa em R$ somente quando houver snapshot/tarifas imutáveis vinculados à submissão; não usar configurações atuais como substituto da memória financeira.

## Fase 36 — Impressão Inteligente em A4 (concluída e homologada)
- [x] Auditoria dos geradores oficiais, cabeçalhos, paginação, rodapés, assinaturas e pipeline de validação.
- [x] Política de auto-fit limitada a grupos de até 18 profissionais.
- [x] Efetivos mede a altura real de todas as linhas antes de tentar a densidade especial; só usa uma página se a tabela inteira cabe antes da faixa reservada de assinatura/validação.
- [x] Efetivos mantém o layout compacto normal se o conteúdo não couber; não corta linhas nem remove campos.
- [x] Contratados aplica fonte/padding menores em grupos compactos pequenos com ou sem assinatura, mantém a margem inferior adequada ao caso e preserva as quebras automáticas do jspdf-autotable.
- [x] PDFs preservam A4 paisagem, cabeçalhos institucionais, colunas, dados, assinaturas, selo e paginação.
- [x] Testes sintéticos adicionados para 8/15/18 Efetivos com assinatura, 18 Contratados com e sem assinatura, conteúdo longo e 35/60 linhas mantendo páginas adicionais.
- [x] Homologação técnica comprovada no commit `645e2036` em 19/12/2026: `bun x tsc --noEmit` 0 erros e 594 testes Vitest aprovados.
- [ ] Confirmar legibilidade física da tipografia densa no A4 a 100% diretamente com a equipe técnica da Secretaria.

## Fase 37 — Central de Pendências, Prazos de Envio e Visão 360° de Unidades (Fases 09 e 11 do Projeto Geral)
- [x] Auditoria técnica da rota `/pendencias`, da área existente de Frequências e dos utilitários de prazo; identificado e preservado o fluxo atual de devolução/retificação e o escopo de unidades por `useUnitScope()`.
- [x] Contagem regressiva do prazo da competência integrada ao resumo existente de Pendências e Retificações, com atualização por minuto e aviso explícito de que folhas devolvidas continuam liberadas para correção e reenvio após o prazo original.
- [x] Base da classificação inteligente implementada e integrada aos indicadores da competência: rascunhos vencidos, correções pendentes e folhas enviadas aguardando aprovação.
  - [x] Prazo vencido só é classificado como ação necessária do Diretor quando a folha está em rascunho; folhas devolvidas/rejeitadas/com_pendências mantêm a política oficial de retificação.
  - [x] Integrar à interface os alertas cadastrais de setor ausente e PIS/CPF ausente, sem tratar ausência de setor como bloqueio.
  - [x] Integrar a identificação de apontamentos zerados inconsistentes usando a mesma regra de pré-envio já existente nas grades.
- [x] Classificação inteligente completa por gravidade integrada à competência:
  - **Críticas:** rascunhos com prazo expirado, folhas devolvidas/rejeitadas/com_pendências e apontamentos zerados segundo a mesma conferência de dias das grades.
  - **Atenção (Cadastrais):** profissionais com vínculo ativo sem setor, PIS ou CPF informado; avisos informativos e não bloqueantes.
  - **Informativas:** folhas enviadas/em análise aguardando homologação do Master.
- [x] Visão 360° de Unidades e Setores: responsável cadastrado, contagem de Efetivos e Contratados com vínculo ativo e status consolidado da competência, respeitando o escopo de useUnitScope().
- [x] Status consolidado não interpreta envio setorial como aprovação geral; “Aprovada” exige folha Geral aprovada para cada tipo com profissionais ativos.
- [x] Ações rápidas de resolução: links contextuais para folha correta (competência, unidade e setor) e para cadastro individual de profissional com alerta cadastral, respeitando a permissão existente `profissional.visualizar`.
- [x] Entrega de alertas cadastrais informativos, apontamentos zerados e responsável da unidade homologada no commit `1265681`: TypeScript 0 erros; Vitest 602/602 em 104 suítes; teste focado 4/4; build e prévia sem erros (HTTP 200), conforme validação operacional informada pelo proprietário.
- [x] Homologação técnica final das novas entregas 360° comprovada no commit `b2226a2`: `bun x tsc --noEmit` com 0 erros; Vitest global 611/611 em 104 suítes; testes específicos da Fase 37 23/23; build de produção e prévia HTTP 200 OK.
- [x] Nesta entrega, preservar banco de dados, RLS, triggers, RPCs, `folha-financeira.ts`, fila serial de autosave (300 ms) e contingência offline; nenhuma alteração foi feita nesses componentes.
- [x] Testes automatizados da Fase 37 executados e aprovados (23/23), cobrindo classificação por gravidade, prazos, apontamentos zerados, vínculos ativos, status consolidado, ações rápidas contextuais e permissão `profissional.visualizar`.
- [x] Critério de aceite da Fase 37: `bun x tsc --noEmit` com 0 erros, suíte Vitest com 100% de aprovação (611/611 em 104 suítes) e build de produção limpo, com prévia HTTP 200 OK.

## Fase 38 — Histórico e Regras Financeiras por Competência (homologação técnica concluída; operacional pendente)
- [x] Auditoria confirmou que os snapshots financeiros por aprovação e a trilha de alteração de parâmetros já existiam no banco; nenhuma duplicação de mecanismo foi criada.
- [x] Definido, sem mudar o comportamento, que a captura permanece na aprovação da folha (status -> aprovada); reaprovação mantém versões anteriores e registra uma nova.
- [x] Nova aba **Histórico** em Configuração Municipal → Folha financeira, com consulta somente de leitura das versões vigentes e substituídas por competência, unidade, setor e tipo de folha.
- [x] Detalhe do snapshot com resumo dos parâmetros e acesso ao JSON completo de regras congeladas.
- [x] Detalhe do snapshot inclui os salários individuais realmente congelados na aprovação (salário-base, cargo e carga semanal), sem buscar valores atuais do cadastro.
- [x] Trilha especializada de parâmetros gerais, nível dos cargos e sincronização salarial, com antes/depois, responsável e data, condicionada à permissão existente auditoria.visualizar.
- [x] Consulta dos snapshots respeita a policy existente de leitura (configuracao.editar / relatorio.visualizar / Master); nenhuma permissão foi ampliada.
- [x] Testes unitários adicionados para resumo dos snapshots, valores monetários pt-BR, ausência de valores, salários individuais congelados, tipos de evento e resumo das alterações.
- [x] Documentação de auditoria e preservação em docs/modernizacao-fase-38.md.
- [x] Nenhuma migration, tabela, coluna, trigger, RPC, policy RLS ou permissão foi alterada; motor financeiro, simulador, salvamento, aprovação e autosave preservados.
- [x] TypeScript estrito (`bun x tsc --noEmit`) com 0 erros.
- [x] Suíte global Vitest: 617/617 testes aprovados em 105 arquivos.
- [x] Vitest focado da Fase 38: 6 de 6 testes aprovados em `src/lib/financeiro-historico.test.ts` (resumo de snapshot, valores pt-BR/decimais, salários individuais congelados, ausência de valores, rótulos e trilha de alterações).
- [x] Build de produção limpo e prévia ativa respondendo HTTP 200 OK.
- [ ] Homologação visual/operacional em campo com Master e perfil que possua `auditoria.visualizar`.

## Fase 39 — Wizard Visual do Piso da Enfermagem (Fase 12 do Projeto Geral)
- [x] Auditoria do fluxo da rota `/piso-enfermagem/conferencia` e do componente atual; preservados `PermissionGate permission="piso.importar"` e os utilitários determinísticos existentes.
- [x] Stepper visual de três etapas criado no componente: Importação/Vinculação, Diagnóstico e Homologação/Exportação; navegação posterior só é liberada após a análise.
- [x] Passo 1: competência AAAA-MM, FOPAG XLSX ou PDFs, autorização opcional de IA para PDFs, Prestadores consolidados/em lote e modelo ministerial XLSX; status visual dos anexos.
- [x] Passo 2: indicadores Total no Ministério, Fontes lidas e Correspondências; painéis separados de Bloqueios e Avisos e filtro por CPF/Nome.
- [x] Passo 3: confirmação explícita do operador, exportação oficial condicionada à ausência de bloqueios e à confirmação, e acesso aos relatórios auxiliares disponíveis.
- [x] Alteração de competência ou arquivos invalida o resultado anterior e retorna o operador ao primeiro passo, impedindo exportação com entradas desatualizadas.
- [x] Testes de componente adicionados para renderização, etapas, confirmação explícita, bloqueio da exportação, filtro e invalidação do resultado.
- [x] Preservação estrita: somente interface, teste de componente e roadmap alterados; rota/permissão e motores de cálculo/históricos preservados; nenhuma alteração em banco, migrations, RLS, triggers ou RPCs.
- [x] Critério de aceite: `bun x tsc --noEmit` com 0 erros, 65 testes de piso e suíte Vitest global com 100% de aprovação (622/622), e build limpo.

## Fase 40 — Confiabilidade do Piso da Enfermagem e Homologação Técnica (concluída; validação de produção sob responsabilidade dos operadores)
- [x] Auditoria do Wizard, das rotas de leitura e dos motores existentes; confirmado que a conciliação permanece local/determinística e que a exportação oficial depende de ausência de bloqueios e confirmação do operador.
- [x] Identificada lacuna de diagnóstico: falhas ao ler FOPAG XLSX e arquivo único de Prestadores não exibiam o nome do documento na etapa de erro.
- [x] Ajustada a camada de interface para contextualizar essas duas falhas sem alterar parsers, cálculos, critérios de conciliação ou formato da exportação.
- [x] Ampliada a suíte de componente para cobrir erro contextual de arquivos, processamento de Prestadores por lote, exportação real após confirmação e invalidação ao substituir arquivos.
- [x] Escopo de preservação: nenhuma alteração em banco, migrations, RLS, triggers, RPCs, permissões, motores de cálculo ou parsers.
- [x] Executar os testes focados da Fase 40 (10/10), os motores de cálculo do piso (65/65), a suíte global (627/627), TypeScript estrito com 0 erros e build limpo no ambiente Bun.
- [x] Definido que a conferência com documentos reais da mesma competência (FOPAG, Prestadores e modelo ministerial), incluindo totais, correspondências, bloqueios e avisos, será executada exclusivamente pelos operadores autorizados na interface de produção; arquivos reais permanecem no ambiente da Secretaria e não são enviados ao chat.
- [x] Fluxo de geração e download do XLSX oficial após confirmação, bloqueio por inconsistência crítica e disponibilidade dos relatórios auxiliares cobertos por testes automatizados com mocks/arquivos de teste; a abertura e conferência de arquivos reais serão feitas pelos operadores em produção.
- [x] Critério de aceite do ciclo de desenvolvimento: TypeScript com 0 erros; Wizard 10/10; motores do Piso 65/65; suíte global 627/627; build limpo e prévia HTTP 200 OK, conforme homologação informada pelo proprietário. A validação documental real permanece como rotina operacional interna da Secretaria.

## Fase 41 — Homologação Operacional Integrada do Ciclo Mensal de Frequências (concluída e formalmente homologada em 21/12/2026)

- [x] Efetivos: `updated_at` incorporado ao estado, à carga inicial e ao payload de salvamento, enviando ao servidor a versão exata lida da linha.
- [x] Contratados: `updated_at` incorporado ao estado, à carga inicial e ao payload de salvamento, enviando ao servidor a versão exata lida da linha.
- [x] Autosave serial: versões devolvidas por cada lote/setor aplicadas ao estado local; edições posteriores durante a requisição permanecem sujas e recebem a versão confirmada para a próxima gravação.
- [x] Troca de competência, unidade ou setor: estado local reinicializado antes da hidratação do novo contexto; cópia de contingência do contexto anterior mantida separada.
- [x] Checkpoint local durante refetch: Efetivos e Contratados registram cópia local de edições com folha previamente carregada durante `isFetching`, sem liberar restauração ou reconciliação antes do término da consulta.
- [x] Homologação técnica do commit `fe4b93cd` informada pelo proprietário: TypeScript estrito 0 erros; autosave 7/7; testes de frequência 81/81 (88/88 focados); suíte Vitest global 627/627 em 106 arquivos; build sem registros de erro e prévia HTTP 200 OK.
- [x] Revalidação técnica do commit `03828be4` informada pelo proprietário: TypeScript estrito 0 erros; `use-folha-contingencia.test.tsx` 5/5; suíte Vitest global 628/628 em 106 suítes; build sem erros e prévia `/auth` HTTP 200 OK.
- [x] Preservação técnica confirmada pelo proprietário: banco, migrations, RLS, triggers, RPCs e regras da Folha Financeira permaneceram intactos; as correções críticas ficaram restritas ao frontend, hook, testes e documentação.
- [x] Homologar acesso real pelos perfis Master, Gestor e Diretor: menus autorizados, permission gates e escopo de unidade conferidos pelos operadores e administradores, sem ampliação de permissões.
- [x] Validar o ciclo de Efetivos e Contratados: lançamentos, autosave, confirmação de `updated_at`, saída e retorno à tela com 100% de persistência informada e isolamento na troca de competência, unidade e setor.
- [x] Exercitar autosave, fila serial, proteção contra conflito, recuperação local e comportamento durante refetch: operação confirmada pelos responsáveis, sem conflitos reportados.
- [x] Homologar o Modal Inteligente: navegação entre registros e tramitações validadas, incluindo fluxos de aprovação dentro das alçadas existentes.
- [x] Conferir a Central de Aprovações: decisões e tramitações verificadas no escopo operacional homologado, respeitando as permissões e alçadas existentes.
- [x] Validar a Central de Pendências, prazos e Visão 360° no ciclo operacional homologado; sem divergências impeditivas reportadas pelos responsáveis.
- [x] Conferir PDFs A4 oficiais: layout, paginação e assinaturas confirmados sem distorções.
- [x] Registrar o resultado da homologação operacional: sucesso informado pelos operadores e administradores; nenhuma documentação com dados pessoais de profissionais foi solicitada ou compartilhada no chat.
- [x] Triagem final de defeitos: nenhuma ocorrência impeditiva ou correção adicional foi reportada na homologação fornecida; permanecem aplicáveis as regras de corrigir somente defeitos reproduzidos e localizados.
- [x] Critério de aceite: ciclo mensal validado de ponta a ponta por perfis autorizados; persistência e isolamento confirmados; contingência/refetch sem conflitos reportados; navegação e aprovações dentro das alçadas; PDFs legíveis; homologação técnica integral (TypeScript 0 erros, contingência 5/5, Vitest 628/628 e build sem erros).
- [x] Fase 41 formalmente encerrada e homologada em 21/12/2026, com base nos resultados técnicos e operacionais informados pelo proprietário.

## Fase 42 — Relatórios Gerenciais Consolidados e Painéis de RH (concluída e homologada)

**Objetivo:** consolidar a experiência de leitura gerencial da Secretaria e das unidades, modernizando os painéis de RH e os relatórios existentes, com indicadores coerentes, filtros compartilhados, navegação contextual e exportações consistentes. A fase deve integrar e aperfeiçoar as estruturas atuais, sem criar painéis duplicados nem alterar regras de negócio.

**Base existente identificada na auditoria inicial:** `src/routes/_authenticated/gestao-rh.tsx`, `relatorios-executivo.tsx`, `relatorios-consolidado.tsx`, o hub `relatorios-gerenciais/`, `relatorio-inteligente.tsx`, além de `src/lib/kpis-forca-trabalho.ts`, `situacao-funcional.ts`, `use-analytics` e agregações já utilizadas pelos painéis. A implementação deverá confirmar os contratos completos de cada módulo antes de qualquer edição.

### Entregas planejadas

- [x] **Entrega 1 — Auditoria e inventário:** mapeadas `/gestao-rh`, `/relatorios-executivo`, `/relatorios-consolidado`, as três visões de Gestão de Pessoas, o hub de Relatórios Gerenciais, `use-analytics`, agregações e regras institucionais. Inventário inicial conferido no repositório pelo proprietário e complementado na auditoria dos arquivos responsáveis.
- [x] **Entrega 2 — Contrato único de indicadores:** criado o adaptador `mapWorkforceDashboardIndicators` que apresenta diretamente `KpisForcaTrabalho` (Total, Ativos, Disponível para escala e Afastados), sem recalcular regras; dados cadastrais atuais separados visualmente dos indicadores de frequência da competência. Na ausência de competência ativa, o hook usa a contagem institucional filtrada já existente em vez de apresentar zeros artificiais. Testes unitários e regressão do hook cobrem a correspondência e esse cenário.
- [x] **Entrega 3 — Filtros e contexto compartilhados:** `/gestao-rh` passou a ler competência e unidade da URL e atualizar os parâmetros com navegação substitutiva; a unidade dos perfis não-Master continua derivada de `useUnitScope`, sem aceitar sobreposição por parâmetro manual na URL.
- [x] **Entrega 4 — Painel Gerencial de RH (primeira entrega visual):** `/gestao-rh` reorganizado em Força de Trabalho — Cadastro Atual e Frequência — Competência; adicionada distribuição cadastral por unidade, setor e vínculo usando consultas existentes e atalhos para relatórios detalhados. A tela mantém as consolidações, alertas, análises avançadas, ranking e exportações existentes.
- [x] **Entrega 5 — Relatórios consolidados:** integrar profissionais, unidades, setores, cargos, funções, estrutura organizacional e dados gerenciais à navegação do hub existente; manter as páginas especializadas, repassar unidade/competência como contexto e evitar rotas duplicadas.
- [x] **Entrega 6 — Exportações consistentes:** alinhar PDF institucional/ABNT, XLSX e CSV aos filtros e registros apresentados; habilitar CSV consolidado no Geral Cargos; preservar o gerador ABNT, metadados, blocos selecionáveis e escopo de leitura.
- [x] **Entrega 7 — Desempenho e resiliência:** o Dashboard RH deixou de executar a consulta não utilizada de equipe profissional (até 1.000 linhas); painel de Inteligência colapsável e carregado apenas ao abrir; agregação inteligente passa a respeitar a unidade selecionada; XLSX/DOCX e módulos ABNT pesados carregados sob demanda; exportação CSV do Geral Cargos separada do pacote XLSX; estados de carregamento com skeletons, erro com nova tentativa e listas vazias protegidas contra falso sucesso.
- [x] **Entrega 8 — Auditoria final de coerência e isolamento (código):** conferida a separação entre cadastro atual e frequência por competência; Dashboard RH e relatórios cadastrais usam o mesmo recorte de unidade quando navegam com contexto; consultas especializadas aplicam unidade selecionada e escopo autorizado; painel de Inteligência também recebe a unidade; `useUnitScope`, `get_my_user_context` e RLS permanecem como limites de acesso. Master mantém visão global quando nenhuma unidade é selecionada e pode filtrar uma unidade; Diretores permanecem limitados às unidades autorizadas. A comparação numérica com registros reais continua dependente da homologação operacional.

### Diretrizes obrigatórias de preservação

- Não criar ou alterar tabelas, colunas, migrations, RLS, triggers, RPCs ou políticas de banco nesta fase sem autorização explícita.
- Não recalcular ou redefinir regras de situação funcional, ativos, disponíveis para escala, afastamentos, desligamentos, frequência, aprovação ou folha financeira.
- Não ampliar permissões nem alterar isolamento de unidades; reutilizar os permission gates e hooks existentes.
- Não substituir consultas ou agregações consolidadas sem comparar resultados e adicionar testes de regressão.
- Não remover relatórios, campos, exportações ou atalhos existentes antes de comprovar que a função foi preservada em destino equivalente.
- Manter interface leve, com carregamento incremental e exportadores sob demanda, adequada também a computadores com 4 GB de RAM.

### Sequência de execução e critérios de aceite

1. Concluir a auditoria e aprovar o mapa de fontes, indicadores, permissões e arquivos responsáveis.
2. Implementar o contrato e o contexto de filtros compartilhados, com testes de regressão.
3. Modernizar o painel gerencial de RH e integrar as visões consolidadas.
4. Uniformizar exportações e corrigir apenas problemas reproduzidos de desempenho ou consistência.
5. Homologar TypeScript estrito com 0 erros, testes focados e suíte global sem regressões, build de produção limpo, prévia HTTP 200, indicadores conciliados e escopo de acesso preservado.

- [x] **Validação técnica das Entregas 2 a 4 — homologada pelo proprietário no commit `c8d11b0c`:** TypeScript estrito 0 erros; testes focados 11/11 (`workforce-dashboard` 7/7 e `use-analytics` 4/4); Vitest global 632/632 em 106 arquivos; build de produção `exit 0`; prévia HTTP 200 em `/auth` e `/gestao-rh`; preservação de banco, migrations, RLS, RPCs, regras financeiras, autosave e Piso confirmada. Evidências fornecidas pelo proprietário; não foram executadas novamente pelo assistente.
- [x] **Validação técnica das Entregas 5 e 6 — homologada pelo proprietário até `a79a1bdd`:** TypeScript estrito 0 erros; Vitest global 632/632 em 106 arquivos; build de produção `exit 0`; prévia HTTP 200 em `/auth`, `/gestao-rh` e `/relatorios-gerenciais`; preservação de banco, migrations, RLS, triggers, RPCs, regras financeiras, autosave e Piso confirmada. Evidências fornecidas pelo proprietário; não foram executadas novamente pelo assistente.
- [x] **Homologação técnica final das Entregas 7 e 8:** validada no ambiente Bun sobre o commit f35844f9 com TypeScript 0 erros, Vitest 632/632 em 106 arquivos, build de produção sem erros e prévia HTTP 200 em /auth, /gestao-rh e /relatorios-gerenciais. Carregamento sob demanda, skeletons, retry e isolamento por unidade confirmados.

**Estado atual da Fase 42:** as Entregas 1 a 8 estão implementadas e a homologação técnica final foi concluída pelo proprietário no commit `f35844f9`, com TypeScript estrito sem erros, Vitest 632/632 em 106 arquivos, build de produção aprovado, prévia HTTP 200 nas três rotas conferidas e preservação das regras de banco e negócio. Os relatórios cadastrais continuam refletindo o cadastro atual; competência é apenas referência dos dados de frequência. A conciliação numérica com os registros reais permanece uma conferência operacional específica, sem alterar a homologação técnica registrada nesta fase.
- [x] **Fase 42 formalmente encerrada e homologada em 21/12/2026**, com modernização visual, relatórios consolidados, exportações consistentes e otimização de desempenho.

**Situação consolidada das Fases 34 a 42:** As Fases 34 a 42 tiveram suas implementações concluídas e respectivas homologações técnicas registradas. Permanecem algumas conferências operacionais específicas, documentadas no roadmap, que poderão ser consolidadas na auditoria geral da Fase 43.

## Fase 43 — Auditoria Integrada de Fluxos e Consolidação Operacional do Projeto Geral (concluída no escopo técnico/documental; automação transferida para a Fase 44)

**Objetivo:** consolidar e verificar de ponta a ponta a integração de todas as frentes entregues no Projeto Geral de Modernização e Usabilidade, unificando o roteiro de conferência das validações operacionais remanescentes das Fases 34, 35, 36 e 38, sem reescrever ou duplicar código existente.

### Escopo planejado

- [x] **Consolidação do roteiro de validações operacionais:** checklist unificado para Fases 34, 35, 36, 37, 38, 39 e 42 registrado em `docs/roteiro-homologacao-fase-43-etapa-4.md`. A execução dos cenários de campo permanece pendente.
- [x] **Transferência dos fluxos ponta a ponta para automação:** o percurso Frequência → Aprovações → Pendências/Retificação → Financeiro/Piso → RH foi especificado e incorporado ao escopo E2E da Fase 44. A transferência do escopo não significa que os testes já foram executados.
- [x] **Transferência da matriz de isolamento e alçadas para automação:** os testes autenticados por sessão normal/JWT de Master, Gestor, Diretor e Auditor passaram ao escopo da Fase 44. Nenhuma alteração automática de acesso será feita.
- [x] **Homologação técnica ratificada por identidade do código:** a `main` atual difere do commit homologado `f35844f9` somente em documentação. Permanecem aplicáveis os resultados registrados pelo proprietário naquele commit: Vitest 632/632 em 106 arquivos, TypeScript estrito 0 erros, build de produção aprovado e prévia HTTP 200 nas três rotas conferidas. Não houve nova execução neste fechamento documental.

### Execução documentada — Etapa 2 (21/12/2026)

- [x] **Auditoria de código dos fluxos integrados:** mapeados lançamento/autosave/contingência, envio e retificação, pré-conferência e aprovação em lote, triggers de snapshot, projeção financeira, Wizard do Piso e indicadores/relatórios de RH. Evidências e arquivos verificados em `docs/auditoria-fase-43-etapa-2.md`.
- [x] **Correção do roteiro de navegação:** a visão de folhas devolvidas/aguardando reenvio e o contador do prazo original estão em `/frequencias` (`RetificacoesOverview`); `/pendencias` é a central de pendências operacionais e contém atalho para `/aprovacoes?status=com_pendencias`.
- [ ] **Validação operacional ponta a ponta:** executar o fluxo com sessão autenticada e registros designados para homologação, sem usar folhas oficiais para simular alterações ou falhas.
- [ ] **Conciliação dos indicadores RH:** conferir os totais atuais de Ativos e Disponíveis na base autorizada, utilizando a mesma data, escopo e filtros. Os valores 884/814 aparecem como fixture de teste e não comprovam os totais atuais da produção.
- [ ] **Conferência financeira/Piso:** selecionar snapshot real existente em registro de homologação e validar a projeção histórica; executar o Wizard com arquivos de teste da mesma competência, sem alterar tarifas nem reaprovar folhas oficiais.

**Estado da Etapa 2:** auditoria estática do código concluída. Os percursos interativos e a conciliação de dados que não foram executados foram transferidos para automação E2E na Fase 44; não são declarados como testes aprovados.


### Execução documentada — Etapa 3 (21/12/2026)

- [x] **Auditoria estática de autorização:** conferidas as camadas de sessão, `PermissionGate`, `usePermissions`, `useUnitScope`, `ensurePermission`, server functions e policies RLS versionadas. Relatório: `docs/auditoria-fase-43-etapa-3.md`.
- [x] **Mapeamento de rotas sensíveis:** identificados os gates e as validações server-side de Aprovações, Piso e Auditoria Gerencial; registrados os fluxos de Gestão RH, Relatórios, Pendências e anexos que dependem de escopo/RLS.
- [x] **Leitura de metadados RLS da instância ativa:** confirmadas policies permissivas com `true` em `usuario_unidades` (SELECT e ALL) e condição `OR true` na inserção de `documentos`; ambas com privilégios SQL para `authenticated`. A policy ALL de vínculos também dispara triggers de auditoria/sincronização, mas estas não são guards de autorização.
- [x] **Avaliação da permissão por unidade do Diretor:** a função `has_permission` efetivamente instalada retornou true para 113/113 pares Diretor/unidade não vinculados em `frequencia.visualizar`, `profissional.visualizar` e `documento.visualizar` (10 Diretores ativos não Master). A avaliação foi da função e expressão RLS; não foi emitida chamada PostgREST autenticada como esses usuários.
- [x] **Simulação de RLS como `authenticated`:** sessão de teste com claims de Diretor ativo, limitada a leitura e transação revertida, confirmou em unidade não vinculada 86 profissionais, 38 documentos, 10 folhas de efetivos e 148 linhas de frequência; também retornou 1.140 snapshots, 49.866 eventos de auditoria e 30 vínculos de outros usuários. Frequências de contratados permaneceram em 0 por usarem helper de vínculos. Nenhum dado pessoal foi apresentado e nenhum registro foi gravado.
- [ ] **Teste PostgREST com JWT assinado (somente leitura):** comparar a leitura permitida na unidade vinculada e a negativa fora dela pelo fluxo normal de login/API, sem alterar previamente as policies. A simulação via `request.jwt.claims` e `SET LOCAL ROLE authenticated` não substitui o teste ponta a ponta. Se houver divergência, registrar evidências e preparar proposta corretiva separada, sem aplicação automática.
- [x] **Auditoria da policy efetiva de snapshots:** confirmado que `ffs_select` permite leitura global por `relatorio.visualizar` ou `configuracao.editar`, sem unidade. A instância contém 1.140 snapshots (794 ativos, 346 históricos) em 13 unidades; as 10 contas Diretor ativas passam na condição global de `relatorio.visualizar`.
- [x] **Auditoria da trilha global:** a policy efetiva de `audit_log` não filtra unidade; as 10 contas Diretor ativas possuem `auditoria.visualizar`.
- [ ] **Decisão institucional e teste de alçadas financeiras:** a Secretaria deve definir quem pode consultar snapshots e trilha interunidades; em seguida, testar via sessão real e exportações.
- [x] **Conferência do MFA efetivo:** `is_master` instalado não verifica AAL, `is_master_db` delega a `is_master` e `has_permission_core` retorna true pelo bypass Master antes de verificar a permissão. Há 4 contas Master ativas, nenhuma com fator MFA verificado e o perfil Master está com `admin_2fa_required = false`; o contexto instalado não retorna `perfil_admin_2fa_required`.
- [ ] **Teste e correção de MFA server-side:** exigir AAL2 no backend para Master e demais perfis administrativos conforme política aprovada; validar chamadas diretas de server functions em AAL1 e AAL2.
- [x] **Auditoria da expiração de vínculo:** a função instalada `get_minhas_unidades_ids()` não filtra `data_fim`; a trigger observada desativa assinaturas pessoais, mas não remove o vínculo nem bloqueia autorização. Na contagem atual há 31 vínculos não removidos e 0 vencidos; portanto, o risco temporal está confirmado no código, mas não há ocorrência vencida materializada na contagem consultada.
- [ ] **Decisão e teste da expiração:** confirmar a regra institucional de revogação temporal e testar um vínculo expirado em ambiente de homologação.
- [x] **Critério Master efetivo confirmado:** a função instalada usa `acesso_todas_unidades OR acesso_todas_secretarias` ou códigos administrativos. `is_master_db` e `is_master_core` são wrappers para `is_master`; a função não aplica MFA. Na contagem atual há 4 contas Master ativas, todas com ambas flags globais, nenhuma com fator MFA verificado.
- [ ] **Homologação da regra de Master:** confirmar formalmente o critério de acesso global e a exigência de MFA antes de implementar correções.
- [ ] **Homologação da matriz de alçadas:** executar testes autenticados com contas de homologação Master, Gestor, Diretor e Auditor, incluindo URL direta, chamadas diretas, leituras RLS e exportações. Qualquer correção identificada deve ser proposta em etapa separada, após comparação antes/depois e autorização expressa.

**Estado da Etapa 3:** auditoria de código, leitura de metadados e simulação SQL limitada concluídas. A simulação com `SET LOCAL ROLE authenticated` e claims de teste identificou condições de autorização que precisam ser comparadas com uma sessão normal de login/JWT assinado. Esse resultado de simulação não comprova, por si só, que um Diretor usando a aplicação normalmente tenha visualizado dados de outra unidade; portanto, os apontamentos ficam classificados como verificações preventivas, não como incidente operacional observado. Nenhuma regra de acesso será corrigida automaticamente. A confirmação ponta a ponta e a matriz de alçadas foram transferidas para automação na Fase 44. Nenhum código, SQL, migration, policy, trigger, RPC, grant ou permissão foi alterado.



### Execução documentada — Etapa 4 (21/12/2026)

- [x] **Matriz única de homologação preparada:** reunidos os testes operacionais das Fases 34, 35, 36, 37, 38, 39 e 42, o percurso integrado, os critérios de aceitação e o registro de evidências em `docs/roteiro-homologacao-fase-43-etapa-4.md`.
- [x] **Diretriz de preservação explicitada:** nenhuma alteração em código de aplicação, fluxo de negócio, cálculos, banco, RLS, permissões, triggers ou RPCs nesta preparação.
- [x] **Validação preventiva separada:** a simulação SQL da Etapa 3 não será tratada como comprovação de acesso indevido pela sessão normal; qualquer proposta corretiva exigirá teste com JWT assinado, comparação antes/depois e autorização expressa.
- [ ] Executar os cenários operacionais com registros designados de homologação e anexar evidências anonimizadas (OP-34, OP-35, OP-36, OP-37, OP-38, OP-39 e OP-42).
- [x] Ratificar a integridade técnica por comparação: nenhuma alteração de código de aplicação, testes ou configuração desde `f35844f9`; a homologação 632/632, TypeScript 0 erros e build aprovado permanece no mesmo snapshot funcional.
- [ ] Conferir a matriz Master/Gestor/Diretor/Auditor por sessão autenticada normal, sem alterar regras durante a medição.

**Estado da Etapa 4:** consolidação do roteiro e ratificação técnica concluídas por comparação com o commit `f35844f9`. A execução prática, a conciliação quantitativa e a matriz autenticada de perfis foram transferidas para a Fase 44, com execução automatizada e ambiente isolado.

### Execução documentada — Etapa 5 (21/12/2026)

- [x] **Relatório de consolidação técnica emitido:** `docs/relatorio-final-fase-43.md` registra as entregas concluídas, a evidência técnica herdada da Fase 42, o comparativo entre commits e as conferências operacionais ainda necessárias.
- [x] **Preservação confirmada no comparativo:** entre `f35844f9` e `9d339fc`, os arquivos alterados foram exclusivamente documentos Markdown; nenhum código de aplicação, teste, configuração ou SQL foi modificado.
- [x] **Estado dos riscos preventivos corrigido:** a simulação SQL da Etapa 3 não é descrita como prova de exposição durante o uso normal. O teste por JWT assinado continua pendente e qualquer correção depende de proposta separada e autorização expressa.
- [x] **Encerramento técnico/documental da Fase 43:** concluído. Os cenários OP-34 a OP-42 aplicáveis, o percurso integrado e a matriz de perfis não executados foram transferidos para a Fase 44, sem registrar aprovação fictícia.

**Estado final da Fase 43:** fase encerrada no seu escopo de auditoria, consolidação técnica e documentação. Não será mantida uma fila de homologação manual como bloqueio para avançar no roadmap. Os testes interativos, autenticados e repetíveis passam a ser construídos na Fase 44; até serem executados, permanecem explicitamente não comprovados. A conferência de impressão física continua sendo uma validação material específica, não substituível por screenshot ou geração automatizada de PDF.


## Fase 44 — Automação Integrada de Testes E2E e Evidências (iniciada em 21/12/2026)

### Etapa 1 — Estrutura E2E somente leitura (23/12/2026)

- [x] `@playwright/test` instalado e confirmado em `node_modules`, versão `1.66.1`; declarado em `devDependencies` e registrado no `bun.lock`; criado `playwright.config.ts` com `e2e/`, `workers: 1`, `retries: 0`, `E2E_BASE_URL` obrigatório, relatório HTML e screenshot apenas em falha.
- [x] Adicionado o comando `test:e2e`; o Vitest mantém descoberta restrita a `src/**/*.test.ts(x)` e exclui explicitamente `e2e/**`.
- [x] Criado `e2e/guard.ts` como fixture automático: intercepta REST, Storage, Functions e Auth; bloqueia chamadas fora da política com HTTP 403 local; anexa relatório sanitizado e falha diante de bloqueios inesperados.
- [x] Auditoria das RPCs no banco ativo: allowlist efetiva limitada a `get_my_user_context`, `get_my_permissions`, `is_master` e `get_dashboard_monthly_evolution`. `hsm_config_ler` foi excluída por executar INSERT; `has_permission`, `mfa_exigido_nao_atendido` e `piso_extracao_config_ler` foram excluídas pelo efeito transitório de cache via `set_config`.
- [x] Autenticação UI preparada em `e2e/auth.ts` para MASTER/GESTOR/DIRETOR/AUDITOR, com variáveis de ambiente e skip claro quando faltarem credenciais; campos sensíveis são limpos e trace/vídeo permanecem desabilitados.
- [x] Criado o smoke `e2e/smoke-login.spec.ts`: login MASTER, confirmação do título real `Central de Comando`, bloqueio de `log_client_action` e `track_uso`; `get_dashboard_summary` continua bloqueada por não constar na allowlist explícita.
- [x] Documentadas as regras de navegação somente leitura em `e2e/README.md`; relatórios e artefatos Playwright foram adicionados ao `.gitignore`.
- [x] Adicionado `e2e/` e `playwright.config.ts` à verificação TypeScript estrita.
- [x] Validação automatizada no commit `68870c60`: Vitest **711/711 em 114 arquivos**, com `e2e/**` excluído; build automático da prévia **aprovado**, `in_sync: true`, execução `br_7fb55bd4-a531-513c-be4f-b9f5a8322048` e sem `build-errors.log`.
- [ ] Executar manualmente `bun x tsc --noEmit`; essa verificação TypeScript estrita não foi executada nesta etapa e não deve ser inferida apenas pelo build automático da prévia.
- [ ] Instalar o Chromium com `bunx playwright install chromium` e executar o smoke E2E somente após autorização e conferência das contas de teste. Nenhum E2E foi executado contra a produção nesta etapa.

**Decisão de execução:** E2E somente leitura nos dados funcionais de produção, sem gravações de negócio, sem registro de login na auditoria da aplicação (`log_client_action`) e sem telemetria (`track_uso`). A exceção explícita é o login normal pelo endpoint `POST /auth/v1/token?grant_type=password`, que cria/atualiza a sessão interna do Supabase Auth; por isso a garantia não inclui persistência interna do próprio serviço de autenticação. O guard também permite somente o `GET /auth/v1/user` necessário à guarda de sessão e preflight CORS sem payload.

**Estado da Etapa 1:** estrutura, proteção de rede, helper de login e smoke test preparados e commitados. A suíte Vitest (711/711) e o build automático da prévia foram aprovados. Permanecem pendentes a execução manual de `tsc --noEmit`, a instalação do Chromium e o smoke E2E, que depende de autorização e contas próprias para teste. Nenhum E2E foi executado contra a produção nesta etapa. A allowlist não libera outras RPCs, incluindo leituras fora da lista fornecida.

### Etapa 2 — Fechamento da cobertura Realtime no guard (23/12/2026)

- [x] Incluir `/realtime/v1` na política HTTP: somente preflight CORS é permitido; chamadas efetivas são bloqueadas localmente com HTTP 403 `E2E_READ_ONLY_BLOCKED`.
- [x] Interceptar WebSockets por `context.routeWebSocket()` antes do uso das páginas, sem encaminhamento ao servidor; registrar método `WS` com URL sanitizada e fechar localmente com código 1008 e razão `E2E_READ_ONLY_BLOCKED`.
- [x] Adicionar `expectBlockedRealtime()` e `blockedRealtimeCount()`; bloqueios Realtime não declarados continuam sendo falhas do teste.
- [x] Declarar no smoke de login o bloqueio Realtime como esperado, com mínimo 0 devido à variação de timing dos canais.
- [x] Criar `e2e/guard-realtime.spec.ts` com host fictício `.invalid` interceptado localmente, cobrindo HTTP 403, fechamento WebSocket e ausência de query string/`apikey` no conteúdo sanitizado usado pelo relatório.
- [x] Corrigir os dois erros de TypeScript identificados no guard no commit `d222c0ae`: importar `expect` de `@playwright/test` e classificar chamadas Realtime com `namespaceFor(url.pathname)`.
- [x] Build automático da prévia aprovado e sincronizado (`in_sync: true`), execução `br_e3b473d4-0b02-5208-85bc-7ca64167ac20`, sem erros em `build-errors.log`.
- [x] Executar o teste isolado `e2e/guard-realtime.spec.ts`: **1/1 aprovado em 862 ms**, comprovando HTTP 403 `E2E_READ_ONLY_BLOCKED`, fechamento local do WebSocket (1008 / `E2E_READ_ONLY_BLOCKED`) e sanitização de `apikey`/query strings. A execução usou configuração temporária em `/tmp` e Chromium 1248 disponível no sandbox; não acessou a prévia, a produção nem conta MASTER.
- [x] Atualizar `e2e/README.md` com cobertura HTTP/WebSocket e regras de sanitização.
- [ ] Executar manualmente `bun x tsc --noEmit`; o build automático da prévia não substitui essa verificação estrita.
- [ ] Alinhar/instalar o Chromium 1260 solicitado pelo Playwright `1.66.1` e repetir o teste isolado usando a configuração padrão do projeto; o resultado 1/1 acima foi obtido com Chromium 1248 e configuração temporária.
- [ ] Executar o smoke E2E autenticado (`e2e/smoke-login.spec.ts`) somente após conferir as credenciais de teste e obter autorização explícita para uma URL definida; não foi executado nesta etapa.

**Estado da Etapa 2:** bloqueio HTTP/WebSocket Realtime implementado, corrigido e validado funcionalmente em teste isolado (1/1); build automático da prévia aprovado e sincronizado. Permanecem pendentes o TypeScript estrito manual, o alinhamento do Chromium 1260 com a configuração padrão e o smoke autenticado em URL autorizada. O teste Realtime foi executado exclusivamente contra host fictício `.invalid`, sem acessar a prévia, produção ou conta MASTER. A exceção de autenticação documentada na Etapa 1 permanece: `POST /auth/v1/token?grant_type=password` cria/atualiza a sessão interna do Supabase Auth; esta validação isolada não realizou login nem alterou sessão.

### Etapa 3 — Validação técnica da automação E2E (28/12/2026)

- [x] Confirmar a cópia testada: `git rev-parse --short HEAD` retornou `c0c6b5fe`; `git status --short` permaneceu vazio antes e depois da execução técnica inicial.
- [x] TypeScript estrito: `bun x tsc --noEmit` terminou com `EXIT_CODE=0`, sem erros, no commit-base `c0c6b5fe`.
- [x] Instalar o navegador exigido pelo Playwright `1.66.1`: Chromium `1260`, Chrome Headless Shell `1260` e FFmpeg `1013` foram instalados em `/tmp/pw-browsers`, contornando a pasta padrão de navegadores somente leitura.
- [x] Teste `e2e/guard-realtime.spec.ts` com configuração padrão e host fictício: 1/1 aprovado; HTTP 403 `E2E_READ_ONLY_BLOCKED`, fechamento WebSocket `1008 / E2E_READ_ONLY_BLOCKED` e sanitização confirmados.
- [x] Corrigir o atalho `test:e2e` no commit `3fc231c2`, somente em `package.json` (+1/-1), apontando para o CLI local do Playwright `1.66.1`; execução oficial validada.
- [x] Corrigir o seletor do botão Entrar no commit `ff537ed1`, somente em `e2e/auth.ts` (+1/-1), restringindo o clique ao botão dentro do formulário e evitando ambiguidade com a aba superior.
- [x] Permitir leituras `HEAD` de recursos REST não-RPC no commit `2fa57056`, somente em `e2e/guard.ts` (+1/-1). Chamadas RPC continuam sujeitas à allowlist; Realtime continua bloqueado.
- [x] Smoke MASTER autenticado em modo somente leitura aprovado no commit `2fa57056`: execução oficial `bun run test:e2e -- e2e/smoke-login.spec.ts`, usando a prévia local `http://localhost:8080`, `PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers` e credenciais privadas `E2E_MASTER_EMAIL` / `E2E_MASTER_PASSWORD`; **1/1 aprovado**, duração do teste **4.8 s**, total **5.4 s**, `TEST_EXIT=0`.
- [x] Resultado do smoke: login do perfil Administrador Master concluído sem exigir MFA; título **Central de Comando** confirmado; leituras `HEAD` de `unidades`, `notificacoes` e `pendencias` permitidas; `log_client_action`, `track_uso`, `get_dashboard_summary` e canais Realtime bloqueados pelo guard.
- [x] Nenhuma gravação funcional foi permitida; nenhum workflow do GitHub Actions foi acionado e nenhuma alteração em banco, RLS, RPCs ou permissões foi realizada.
- [x] Aprovar a navegação E2E somente leitura dos perfis MASTER e DIRETOR_UNIDADE na Etapa 4; a cobertura dos demais perfis permanece separada.
- [x] Completar a conferência somente leitura dos perfis GESTOR, CONSULTA e ADMINISTRATIVO, com resultados registrados na Etapa 5 da Fase 44. O perfil AUDITOR não está disponível no cadastro de perfis desta execução.

**Ressalva de autenticação:** o login real por `POST /auth/v1/token?grant_type=password` cria/atualiza a sessão interna do Supabase Auth. A garantia do smoke é de bloqueio das gravações funcionais, auditoria da aplicação (`log_client_action`) e telemetria (`track_uso`); não significa ausência de persistência interna do próprio serviço Auth.

**Estado da Etapa 3:** validação técnica e primeiro smoke MASTER somente leitura concluídos. TypeScript estrito sem erros, Chromium `1260` instalado no diretório temporário, teste isolado Realtime aprovado e smoke MASTER aprovado (1/1; teste 4.8 s, total 5.4 s) na prévia local. Permanecem pendentes os demais perfis e telas da matriz E2E. A URL externa da prévia protegida pelo login do Lovable não foi usada; a execução autenticada ocorreu em `http://localhost:8080`. A ressalva do Supabase Auth permanece explícita.

### Validação complementar — correção de permissões do perfil Diretor (28/12/2026)

- [x] Publicar a migration `supabase/migrations/20261228122515_fix_has_permission_core_profile_concedida_true.sql` no commit `bbe5c3c1` (um único arquivo, 93 linhas), exigindo `concedida = true` ao consultar `public.perfil_permissoes`.
- [x] Aplicar a migration no projeto Supabase `aybbfciidtdbhieordqw`; versão `20261228122515` registrada no histórico remoto.
- [x] Verificar a função ativa `public.has_permission_core(uuid,text,uuid,uuid)`: predicado `AND concedida = true` presente; assinatura, `plpgsql`, `STABLE`, `SECURITY DEFINER`, `search_path=public`, proprietário e permissões de execução preservados.
- [x] Validar em sessão somente leitura com perfil Diretor de Unidade: rota `/auditoria` bloqueada, sem exibição de dados; leitura direta de `audit_log` retornou **0 registros**.
- [x] Confirmar que as rotas legítimas `/` (Central de Comando), `/frequencias` e `/profissionais` continuam acessíveis ao Diretor de Unidade.
- [x] Na verificação relatada, gravações funcionais, auditoria, telemetria e Realtime permaneceram bloqueados; nenhum registro de `perfil_permissoes` foi removido.
- [ ] Melhoria visual opcional: substituir a área em branco ao abrir `/auditoria` por uma mensagem explícita de “Acesso restrito”. A ausência de mensagem não expôs dados e não invalida o bloqueio de autorização.

**Estado da validação complementar:** correção de autorização aplicada no banco e versionada na `main`; teste somente leitura do perfil Diretor confirmou o bloqueio de `/auditoria` e a ausência de linhas em `audit_log`, preservando as três rotas de uso legítimo verificadas. A melhoria de apresentação da negativa permanece opcional e separada, sem urgência de segurança demonstrada pelos resultados atuais.

### Etapa 4 — Navegação E2E somente leitura dos perfis MASTER e DIRETOR_UNIDADE (28/12/2026)

- [x] Criar os testes e2e/master-navigation.spec.ts e e2e/diretor-access.spec.ts no commit 8cf21e43, sem alterar aplicação, banco, permissões, guard, autenticação ou configurações.
- [x] Ajustar o teste MASTER no commit 53b4e6fd: reconhecer a RPC bloqueada compliance_riscos com mínimo 0 e validar o título real "Relatórios (Secretaria)" em /relatorios.
- [x] Aprovar e2e/diretor-access.spec.ts: **1 passed (24.0s)** em modo somente leitura. Acesso liberado em /competencias, /frequencias, /profissionais e /unidades; acesso negado em /aprovacoes, /configuracao, /usuarios e /auditoria; qualquer leitura observada de rest/v1/audit_log retornou lista vazia ([]).
- [x] Aprovar e2e/master-navigation.spec.ts: **1 passed (14.9s; TEST_EXIT=0)** em modo somente leitura; as sete telas /competencias, /frequencias, /aprovacoes, /profissionais, /unidades, /relatorios ("Relatórios (Secretaria)") e /configuracao foram confirmadas sem pageerror.
- [x] Confirmar o bloqueio das RPCs de auditoria/telemetria e Realtime pelo guard, sem gravações funcionais; os testes não exigiram alterações de banco, permissões ou configuração.
- [x] Complementar a matriz de navegação com a conferência somente leitura de GESTOR, CONSULTA e ADMINISTRATIVO, registrada na Etapa 5. O perfil AUDITOR não existe entre os perfis disponíveis para esta execução.
- [ ] Melhoria visual opcional em /auditoria: apresentar mensagem explícita de "Acesso restrito" em vez de área em branco. O bloqueio e a ausência de dados já foram validados; esta melhoria não é requisito de segurança nem condição para a aprovação dos dois perfis.

**Estado da Etapa 4:** navegação automatizada somente leitura homologada para MASTER e DIRETOR_UNIDADE, com os commits 8cf21e43 e 53b4e6fd. Os dois testes passaram nas execuções confirmadas pelo proprietário. A matriz dos demais perfis foi complementada na Etapa 5. A mensagem explícita de "Acesso restrito" em /auditoria continua como correção de apresentação pendente e separada.

### Etapa 5 — Conferência somente leitura dos perfis GESTOR, CONSULTA e ADMINISTRATIVO (28/12/2026)

- [x] **GESTOR:** conforme execução informada pelo proprietário, menu completo exibido, rota /aprovacoes acessível e escopo limitado à unidade Almoxarifado. Nenhuma gravação ou download realizado.
- [x] **CONSULTA:** conforme execução informada pelo proprietário, acesso direto a /aprovacoes bloqueado e escopo correto confirmado. Nenhuma gravação ou download realizado.
- [x] **ADMINISTRATIVO:** conforme execução informada pelo proprietário, /aprovacoes e /configuracao bloqueadas e escopo correto confirmado. Nenhuma gravação ou download realizado.
- [x] Encerrar a cobertura de navegação/permissões dos cinco perfis disponíveis nesta execução: MASTER, DIRETOR_UNIDADE, GESTOR, CONSULTA e ADMINISTRATIVO. O perfil AUDITOR não existe no cadastro disponível.
- [ ] **Relatórios — auditoria de exportações:** botões/ações de PDF, CSV e Excel foram observados como visíveis para GESTOR, CONSULTA e ADMINISTRATIVO. Nenhuma exportação foi acionada nem arquivo baixado; portanto, a permissão efetiva sobre os dados exportados ainda precisa ser verificada antes de classificar o achado como exposição de conteúdo. Auditar o gate visual e a autorização da operação de exportação, sem presumir que ocultar o botão seja controle suficiente.
- [ ] **Auditoria — estado de acesso negado:** para ADMINISTRATIVO, /auditoria abriu uma área vazia sem mensagem explícita de "Acesso negado". Nenhum dado foi exibido. Implementar, em etapa autorizada, um estado visual claro de acesso restrito, preservando o bloqueio atual e sem alterar permissões.
- [ ] Preparar os testes E2E automatizados para GESTOR, CONSULTA e ADMINISTRATIVO. Os novos arquivos/testes somente poderão ser enviados à main após autorização expressa do proprietário; as verificações desta Etapa 5 são resultados de execução manual relatados, não testes Playwright commitados.

**Estado da Etapa 5:** a conferência manual somente leitura dos perfis GESTOR, CONSULTA e ADMINISTRATIVO foi informada como concluída. Nenhuma gravação funcional, exportação ou download foi realizado. A cobertura dos cinco perfis disponíveis está fechada para navegação e escopo no nível conferido; a auditoria das permissões efetivas das exportações e a mensagem de acesso negado em /auditoria permanecem como correções separadas.

### Próximas entregas da Fase 44

- [ ] Auditar e corrigir, após autorização, as ações de exportação PDF/CSV/Excel em Relatórios para GESTOR, CONSULTA e ADMINISTRATIVO; validar autorização no ponto de execução e não apenas visibilidade do botão.
- [ ] Adicionar mensagem explícita de acesso negado/restrito em /auditoria para ADMINISTRATIVO, sem alterar o gate de permissão.
- [ ] Automatizar os testes E2E dos perfis GESTOR, CONSULTA e ADMINISTRATIVO; commitar os novos testes somente após autorização expressa do proprietário.

**Estado da Fase 44:** estrutura E2E e guard somente leitura concluídos; navegação dos perfis MASTER e DIRETOR_UNIDADE aprovada por testes automatizados (commits `8cf21e43` e `53b4e6fd`); GESTOR, CONSULTA e ADMINISTRATIVO conferidos adicionalmente em sessão somente leitura, conforme Etapa 5. A validação complementar do perfil Diretor após a correção de `has_permission_core` permanece registrada (migration `20261228122515`, commit `bbe5c3c1`): `/auditoria` bloqueada e `audit_log` com 0 registros, enquanto Central de Comando, Frequências e Profissionais permaneceram acessíveis. A cobertura dos cinco perfis disponíveis para esta execução está fechada no escopo de navegação/permissões no nível conferido; o perfil `AUDITOR` não existe entre os perfis disponíveis. Permanecem como achados para correção: botões/ações de exportação PDF/CSV/Excel visíveis em Relatórios para GESTOR, CONSULTA e ADMINISTRATIVO (a execução dos downloads não foi realizada; portanto, a exposição efetiva do conteúdo dos arquivos ainda precisa ser verificada); e a rota `/auditoria` para ADMINISTRATIVO que apresentou área vazia sem mensagem explícita de acesso negado, sem dados exibidos no teste. A auditoria das permissões reais das exportações e a correção de apresentação são entregas separadas. Jornadas E2E que exigem gravação dependem de projeto Supabase exclusivo de testes. A execução permanece manual, sem workflows do GitHub Actions.
## Fase 45 — Restauração do Congelamento e Rolagem das Grades de Frequência

**Objetivo:** recuperar nas grades de Efetivos e Contratados o comportamento de colunas fixas usado na referência visual do repositório `test-buddy`, mantendo o fluxo atual de lançamento e a adaptação para telas pequenas.

- [x] Comparar os componentes atuais com a referência `test-buddy`; localizar a diferença no contrato de colunas congeladas, sem necessidade de alterar a base CSS compartilhada.
- [x] Efetivos: congelar Matrícula, Profissional, Situação e Proj no modo normal; no modo compacto, manter Matrícula, Profissional e Situação, pois Proj fica recolhida.
- [x] Contratados: congelar Nº, Matrícula, Nome e CPF no modo normal; no modo compacto, manter Nº, Matrícula e Nome, pois CPF fica recolhido.
- [x] Alinhar cabeçalho, células do corpo e linha de totais às mesmas posições horizontais.
- [x] Preservar a regra responsiva existente: em telas pequenas, somente a coluna principal do nome permanece congelada no corpo da grade.
- [x] Corrigir a exceção CSS mobile para que a regra genérica de descongelamento não remova a coluna principal do nome quando ela também é a última coluna fixa no modo compacto de Contratados.
- [x] Adicionar testes de contrato para a ordem, largura e comportamento normal/compacto das colunas congeladas, além de regressão dos seletores CSS mobile que preservam a coluna principal do nome.
- [x] Preservar os campos editáveis, a sequência de navegação/colagem, autosave, filtros, consultas, exportações, permissões e escopo de unidade.
- [x] Nenhuma alteração em banco, migrations, RLS, triggers, RPCs, grants, dependências ou workflows.
- [x] Verificação parcial no ambiente conectado: compilação isolada do helper com TypeScript estrito; oito assertions Node para offsets/layouts; revisão estática das duas páginas e seletores CSS mobile.
- [x] Executar os testes focados e a suíte Vitest, TypeScript estrito do projeto inteiro e build de produção: Bun/Vitest 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado (4.885 módulos, Exit 0).

**Estado da Fase 45:** alteração de interface e testes de regressão preparados no código. A validação automatizada do snapshot consolidado das Fases 45–52 foi concluída no ambiente Bun: Vitest 653/653 testes, TypeScript estrito 0 erros e build de produção aprovado. As conferências operacionais e a validação material no ambiente real permanecem separadas desta homologação técnica.


## Fase 46 — Ergonomia de entrada numérica nas grades de frequência

- [x] Auditoria da grade compartilhada NumberCell: os lançamentos numéricos recebiam inputMode=text, abrindo teclado textual em dispositivos móveis.
- [x] Criado suporte opcional a inputMode no componente, mantendo type=text para preservar entrada pt-BR, valores textuais legados, seleção, navegação e colagem TSV.
- [x] Efetivos e Contratados passam a sugerir teclado decimal nos campos numéricos de lançamento; indicadores SMS e demais consumidores mantêm o padrão anterior.
- [x] Testes de componente adicionados para teclado decimal opt-in, manutenção de type=text, aceitação de decimal com vírgula e compatibilidade do padrão text.
- [x] Alteração restrita ao frontend, componentes das grades e teste. Sem mudança em autosave, handlers, cálculos, payload, filtros, permissões, escopo, aprovação, exportação, banco, migrations, RLS, triggers ou RPCs.
- [x] Executar os testes focados e a suíte global Vitest no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 46:** ergonomia de teclado virtual implementada de forma opt-in nos campos numéricos de Efetivos e Contratados. Todos os outros usos do NumberCell mantêm inputMode=text por padrão.
 
## Fase 47 — Estados inteligentes das grades de frequência

- [x] Identificada divergência: Efetivos já possuía alerta e nova tentativa para erro da consulta; Contratados não distinguiam falha de consulta de uma folha sem profissionais.
- [x] Criado componente visual compartilhado para carregamento, erro e resultado vazio, utilizando os estilos de estado já existentes da grade.
- [x] Contratados passa a expor falha de consulta com ação de nova tentativa, preservando os dados anteriores quando houver leitura em cache.
- [x] Efetivos mantém o alerta de erro e a nova tentativa já existentes; a grade não apresenta mais estado vazio simultâneo quando a consulta falha.
- [x] Resultados vazios passam a distinguir falta de contexto (competência/unidade), ausência real de profissionais e filtros sem correspondências; quando aplicável, oferecem Limpar filtros pela rotina já existente com flush de autosave.
- [x] Testes do componente cobrem anúncio acessível de carregamento, limpeza de filtros e nova tentativa após erro.
- [x] Nenhuma alteração em consulta, chave/enabled da query, callbacks de filtro, autosave, persistência, cálculos, permissão, escopo, aprovação, exportação, banco, migrations, RLS, triggers ou RPCs.
- [x] Executar Vitest focado e suíte global no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 47:** estados de grade unificados em Efetivos e Contratados; erro de consulta deixa de ser apresentado como ausência de profissionais.

## Fase 48 — Conferência paginada de colagens em lote
- [x] Identificado que a conferência de colagens extensas exibia somente as primeiras 100 alterações, sem navegação para revisar as demais.
- [x] Prévia dividida em páginas de até 100 alterações, com faixa atual, total e navegação anterior/próxima.
- [x] Mantida a altura limitada da tabela e adicionada mensagem explícita quando não há alterações a aplicar.
- [x] Paginação restrita à apresentação: o plano integral continua sendo passado à confirmação e à fila de salvamento existente.
- [x] Teste de componente adicionado para percorrer três páginas, verificar limites de navegação e preservar a confirmação do plano completo.
- [x] Nenhuma mudança em regras de colagem, normalização, autosave, persistência, permissões, escopo, aprovação, exportação, banco, migrations, RLS, triggers, RPCs ou dependências.
- [x] Executar Vitest focado e suíte global no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 48:** prévia de colagem em lote navegável para qualquer volume de alterações, sem truncar o plano usado na confirmação.

## Fase 49 — Avisos de validação acessíveis nas células numéricas
- [x] Auditoria identificou que mensagens já existentes de validate eram exibidas por title e borda visual, mas não estavam associadas programaticamente ao campo.
- [x] NumberCell passa a expor aria-invalid somente quando a validação fornecida retorna uma mensagem.
- [x] Mensagem atual é vinculada por aria-describedby usando texto sr-only, sem alterar a altura/estrutura visual da célula.
- [x] Preservados title, data-invalid e os critérios de validação definidos por cada consumidor.
- [x] Testes adicionados para estados inválido e válido.
- [x] Nenhuma alteração em digitação, normalização, navegação, colagem, autosave, persistência, cálculos, regras, permissões, escopo, aprovação, exportação, banco, migrations, RLS, triggers, RPCs ou dependências.
- [x] Executar Vitest focado e suíte global no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 49:** mensagens de validação das células numéricas passam a ser semanticamente associadas ao campo para tecnologias assistivas, preservando o aviso visual existente.

## Fase 50 — Identificação de alterações pendentes nas grades
- [x] Auditados os ciclos de digitação e confirmação: ambas as folhas marcam `_dirty` no estado local e só limpam o flag após confirmação do snapshot pelo servidor.
- [x] Efetivos e Contratados passam a marcar a linha com `data-dirty` com base no `_dirty` já existente.
- [x] Adicionada sinalização discreta na primeira coluna e na célula de identificação do profissional.
- [x] Indicador inclui texto oculto para leitores de tela; nenhuma mensagem substitui ou altera o AutosaveBadge existente.
- [x] O indicador desaparece somente quando o fluxo atual limpa `_dirty` após a persistência confirmada.
- [x] Nenhuma mudança em debounce, fila serial, snapshot, retry, flush, contingência, payload, gravação, cálculo, validação, consulta, permissão, escopo, aprovação, exportação, banco, migrations, RLS, triggers, RPCs ou dependências.
- [x] Testes adicionados para estado pendente e não pendente.
- [x] Executar Vitest focado e suíte global no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 50:** as duas grades passam a destacar linhas com alterações locais aguardando confirmação do autosave, usando a fonte de verdade já existente.

## Fase 51 — Acompanhamento claro do autosalvamento
- [x] Auditado o fluxo real: o hook já distingue idle, pending, saving, saved e error; ambas as folhas usam o mesmo AutosaveBadge.
- [x] Indicador passa a identificar explicitamente a espera de gravação, a gravação em andamento e a confirmação do servidor.
- [x] Falta de conexão deixa de substituir/ocultar o estado de erro; o texto explica que a nova tentativa aguarda reconexão.
- [x] Retry permanece visível no erro, fica desabilitado offline e é liberado pelo evento online, usando o callback existente.
- [x] O estado idle continua sem badge para não sugerir gravação nova que não ocorreu.
- [x] Adicionados testes para todos os estados, transição online/offline e comportamento do retry.
- [x] Nenhuma mudança no hook, debounce, fila serial, snapshots, retry/flush, persistência, botões Salvar/Enviar, payload, consultas, permissões, escopo, contingência, aprovações, banco, migrations, RLS, triggers, RPCs ou dependências.
- [x] Executar Vitest focado e suíte global no runtime Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado.

**Estado da Fase 51:** acompanhamento do autosalvamento esclarecido sem duplicar estado ou alterar o mecanismo de gravação.

## Fase 52 — Modernização do Resumo Operacional das Folhas de Frequência

- [x] Auditoria dos componentes compartilhados de indicadores, inconsistências e resumo de dias/faltas/atestados, além dos pontos de uso em Efetivos e Contratados.
- [x] Indicadores do topo organizados em dois grupos visuais: situação funcional e lançamentos da folha, mantendo os mesmos 11 campos, valores, fontes e formatação.
- [x] Central de inconsistências com quantidade explicitamente identificada como número de profissionais, estado vazio claro, rótulo acessível e manutenção do mesmo cálculo por `derivarAlertas`.
- [x] A ação de selecionar um profissional na central continua fechando o painel e chamando o mesmo `onGoto` para localizar sua linha.
- [x] Resumo inferior reorganizado em layout responsivo, com conferência cadastral e indicadores de frequência em painéis próprios.
- [x] Rótulo do resumo ajustado para deixar claro que os totais numéricos correspondem às linhas atualmente exibidas após filtros; os valores individuais continuam vindo da linha selecionada.
- [x] Efetivos e Contratados mantêm seus campos específicos de faltas e atestados; nenhum cálculo, agregação, filtro, seleção ou origem de dados foi alterado.
- [x] Testes focados adicionados para agrupamento dos KPIs, estado sem inconsistências, totais da grade, resumo individual e variante compacta.
- [x] Nenhuma alteração em autosave, fila de gravação, navegação/colagem, aprovações, retificação, consultas, payloads, permissões, escopo de unidade, banco, migrations, RLS, triggers, RPCs, grants, dependências ou workflows.
- [x] Executar Vitest focado e suíte completa no ambiente Bun: 653/653 testes em 107 arquivos; TypeScript estrito 0 erros; build de produção aprovado (4.885 módulos, Exit 0).

**Estado da Fase 52:** modernização visual e de acessibilidade implementada no código de Efetivos e Contratados. Homologação técnica automatizada concluída no ambiente Bun: Vitest 653/653 testes em 107 arquivos, TypeScript estrito sem erros e build de produção aprovado. A Fase 44 E2E permanece pausada até existir ambiente de testes isolado; as conferências operacionais próprias das fases anteriores continuam separadas desta homologação técnica.



## Fase 53 — Modernização da Barra de Comandos e dos Filtros das Folhas

- [x] Auditar cabeçalho, filtros e ferramentas de Efetivos e Contratados, confirmando as diferenças funcionais existentes entre as folhas.
- [x] Reorganizar o cabeçalho em faixas responsivas para contexto (competência/unidade) e ações (autosalvamento, status da unidade, Salvar e Enviar), sem alterar handlers, permissões ou estados.
- [x] Reposicionar o Status da Unidade para o cabeçalho operacional, preservando a mesma origem, badge, texto e condições.
- [x] Uniformizar a hierarquia do painel de filtros, busca, seletores, contador e ação Limpar filtros em ambas as folhas.
- [x] Adicionar limpeza visual da busca pelo botão contextual, usando apenas o mesmo setter já ligado ao campo de busca.
- [x] Manter Cargo, Função, Setor múltiplo e Situação Funcional nos mesmos controles e critérios; preservar os chips de Pendências Cadastrais exclusivos de Contratados.
- [x] Organizar FrequencyGridTools em grupos distintos de ações e resumo, com contagem acessível, quebra responsiva e atalhos recolhidos por padrão.
- [x] Preservar o flush antes da troca de unidade/setor, o comportamento atual de Limpar filtros, schema e parâmetros da URL, debounce/fila do autosave, contingência, exportações e navegação da grade.
- [x] Adicionar testes de componente para a estrutura responsiva da barra, projeção dos slots, contagem acessível e pluralização singular.
- [x] Nenhuma alteração em queries, agregações, payloads, cálculos de frequência, Folha Financeira, banco, migrations, RLS, triggers, RPCs, permissões ou workflows.
- [x] Executar Vitest focado (10/10), suíte completa (654/654 em 107 arquivos), TypeScript estrito com 0 erros e build de produção aprovado no ambiente Bun.

**Estado da Fase 53:** modernização visual e ergonômica do cabeçalho, filtros e ferramentas implementada e homologada tecnicamente no ambiente Bun (654/654 testes aprovados, TypeScript estrito sem erros e build de produção aprovado). Nenhuma regra de negócio, banco ou persistência foi alterada.

## Fase 54 — Modernização do Painel Geral de Folhas por Unidade

- [x] Auditar a Visão Geral em `/frequencias`, seus filtros rápidos, cartões por unidade, indicadores consolidados e destinos das folhas.
- [x] Reorganizar o cabeçalho dos cartões com nome da unidade, identificação institucional, status consolidado e badge de pendências em faixa responsiva.
- [x] Dar maior hierarquia aos totais de Efetivos e Contratados ativos, mantendo as mesmas fontes e o mesmo tratamento de indisponibilidade.
- [x] Integrar a contagem e a barra de progresso das folhas em painel único, preservando o recorte do filtro de tipo atual e a acessibilidade do indicador.
- [x] Reorganizar as linhas de Efetivos e Contratados para leitura responsiva, mantendo StatusBadge, contagem de profissionais e data de envio.
- [x] Padronizar os botões de abrir/iniciar folha em altura compacta; preservar `frequencySheetTarget`, contexto de competência/unidade/setores e a mutation existente condicionada a `frequencia.criar`.
- [x] Uniformizar a apresentação dos quatro filtros rápidos, sem alterar estados, critérios ou contagens.
- [x] Auditar `RetificacoesOverview.tsx`; mantido sem alterações por não exigir ajuste para esta entrega.
- [x] Nenhuma alteração em queries, agregações, cálculos de status, `useUnitScope()`, permissões, payloads, navegação, autosave, Folha Financeira, banco, migrations, RLS, triggers, RPCs, grants, dependências ou workflows.
- [x] Executar testes no ambiente Bun: suíte completa (654/654 em 107 arquivos), TypeScript estrito com 0 erros e build de produção aprovado.

**Estado da Fase 54:** modernização visual do Painel Geral de Folhas por Unidade implementada e homologada tecnicamente no ambiente Bun (654/654 testes aprovados, TypeScript estrito sem erros e build de produção aprovado). Nenhuma regra de negócio, banco ou persistência foi alterada. A Fase 44 E2E continua separada e pausada até existir ambiente de testes isolado.

## Fase 55 — Precisão do Contador de Folhas na Visão Geral

- [x] Auditar a relação entre os filtros da Visão Geral, os cartões apresentados e o contador de unidades/folhas.
- [x] Corrigir a contagem para considerar somente as folhas iniciadas nas linhas efetivamente exibidas, respeitando busca, situação rápida e filtro de tipo (Efetivos/Contratados).
- [x] Centralizar a regra em helper puro, sem nova consulta ou estado adicional.
- [x] Adicionar testes cobrindo filtro por tipo, visão conjunta, folhas não iniciadas e resultado vazio.
- [x] Preservar integralmente queries, agregações de negócio, `useUnitScope()`, permissões, navegação, criação de folhas, autosave, aprovação, retificação e persistência.
- [x] Executar testes no ambiente Bun: suíte completa (656/656 em 107 arquivos), TypeScript estrito com 0 erros e build de produção aprovado.

**Estado da Fase 55:** correção pontual da contagem apresentada no Painel Geral implementada e homologada tecnicamente no ambiente Bun (656/656 testes aprovados em 107 arquivos, TypeScript estrito sem erros e build de produção aprovado no commit `a3d13c0a`). Nenhuma consulta, regra de negócio ou estrutura de dados foi alterada.


## Fase 56 — Confiabilidade dos Estados de Consulta e Pendências

- [x] Auditar os estados de carregamento/erro das consultas de folhas e de pendências na Visão Geral.
- [x] Diferenciar explicitamente folha existente, ausência confirmada, consulta em andamento e falha de leitura por meio de helpers puros testáveis.
- [x] Em erro na consulta de folhas, sinalizar indisponibilidade por unidade, disponibilizar nova tentativa e bloquear a criação até a leitura ser recuperada.
- [x] Em carregamento, informar "Consultando folhas..." sem apresentar "Não iniciada"; somente consulta concluída sem registro confirma ausência.
- [x] Tratar carregamento e erro da consulta de pendências: não mostrar zero ou status consolidado enganoso enquanto a contagem não estiver confirmada; disponibilizar nova tentativa.
- [x] Impedir que o filtro "Com pendências" apresente lista vazia como resultado definitivo enquanto a consulta estiver carregando ou com erro.
- [x] Adicionar testes unitários para os estados loading, error, ready, folha existente e ausência confirmada.
- [x] Preservar `useUnitScope()`, permissões, queries, parâmetros de URL, navegação, mutation existente, autosave, retificações e integridade do banco.
- [x] Executar testes no ambiente Bun: suíte completa (659/659 em 107 arquivos), TypeScript estrito com 0 erros e build de produção aprovado.

**Estado da Fase 56:** tratamento explícito de carregamento, erro e sucesso implementado e homologado tecnicamente no ambiente Bun (659/659 testes aprovados em 107 arquivos, TypeScript estrito sem erros e build de produção aprovado no commit `6e1e5704`). Nenhuma query, regra de negócio, permissão, estrutura de banco ou persistência foi alterada.


## Fase 57 — Atalhos de Ação Rápida e Feedback Operacional nas Folhas

**Objetivo:** tornar as ações de envio, envio e aprovação, aprovação e retorno com pendências mais claras, previsíveis e rastreáveis na experiência da folha e na Central de Aprovações, sem alterar as decisões ou regras de tramitação existentes.

**Escopo planejado:**
- [x] Auditar a barra de ações da tela de detalhe da folha, o diálogo de envio, a Central de Aprovações e seus estados de confirmação/processamento.
- [x] Organizar visualmente as ações disponíveis conforme o status atual e as permissões já existentes, sem criar novos caminhos de decisão.
- [x] Melhorar a confirmação contextual das ações, exibindo unidade, competência, tipo de folha e quantidade de profissionais/folhas quando esses dados já estiverem disponíveis.
- [x] Padronizar feedback de processamento e conclusão: enviar, enviar e aprovar, aprovar, retornar com pendências e abrir a próxima folha; impedir cliques repetidos durante a operação.
- [x] Tornar mensagens de sucesso e erro mais específicas para a ação executada, mantendo a origem real do erro e oferecendo orientação clara sem ocultar falhas.
- [x] Preservar resumo pré-aprovação, anexos, observações obrigatórias em retorno/rejeição, confirmação de autosave, fila de análise, abertura da próxima folha e comportamento offline já existentes.
- [x] Preservar exatamente mutations/server functions, payloads, status permitidos, revalidações, histórico, eventos, gates de permissão Master/Gestor/Diretor e regras de decisão individual/conjunta.
- [x] Adicionar testes unitários para as mensagens por status, aprovação simples, aprovação por conjunto, retorno, rejeição e abertura da próxima folha.
- [x] Nenhuma alteração em consultas de negócio, cálculos, folha financeira, autosave, banco, migrations, RLS, triggers, RPCs, grants, permissões ou workflows.
- [x] Executar Vitest focado (3/3), suíte completa (662/662 em 108 arquivos), TypeScript estrito (0 erros) e build de produção aprovado no ambiente Bun.

**Estado da Fase 57:** implementação e homologação técnica automatizada concluídas com sucesso no commit `9968e142`. No ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (3/3), a suíte completa passou (662/662 testes em 108 arquivos) e o bundle/build de produção foi aprovado. Permanecem preservadas as consultas, mutations, payloads, regras de negócio, permissões, autosave e estrutura de banco. As conferências operacionais de campo continuam separadas, e a automação E2E da Fase 44 permanece pausada até existir ambiente de testes isolado; nenhuma dessas atividades bloqueia o encerramento técnico da Fase 57.

## Fase 58 — Consistência dos Status e Rastreabilidade das Folhas de Frequência

**Objetivo:** manter o status formal da tramitação coerente entre a Visão Geral, as grades, a tela de detalhe e a Central de Aprovações, oferecendo rastreabilidade acessível à unidade sem modificar decisões ou regras de negócio.

- [x] Auditar o catálogo central de status, os estados setoriais, o resumo 360°, as datas disponíveis na folha e a trilha já utilizada em Aprovações.
- [x] Registrar `parcialmente_enviada` no domínio `frequencia` com rótulo, ícone, variante, token warning e descrição; substituir os badges inline de Efetivos e Contratados pelo catálogo central.
- [x] Reutilizar `TrilhaDialog` existente no detalhe da folha, exibindo histórico de transições, autor, data e justificativa conforme os registros já disponíveis.
- [x] Exibir no cabeçalho as datas de envio e aprovação quando preenchidas no próprio registro da frequência.
- [x] Preservar o status `APROVADA` quando todas as folhas gerais esperadas estiverem formalmente aprovadas; manter a contagem de pendências secundárias visível sem rebaixar a aprovação.
- [x] Sincronizar após envio, aprovação e devolução as chaves reais de cache da aplicação: `frequencia`, `frequencias`, `aprovacoes-list` e `competencia-unidades-freq`. A chave literal `frequencias-geral` não existe no código atual e não foi criada.
- [x] Adicionar testes focados para o catálogo de status e para aprovação formal com pendências secundárias.
- [x] Preservar queries de negócio (exceto acrescentar a leitura das duas datas já persistidas), mutations, payloads, permissões, autosave serial, banco, migrations, RLS, triggers, RPCs, Folha Financeira e conferências operacionais.
- [x] Executar Vitest focado (17/17), suíte completa (663/663 em 109 arquivos), TypeScript estrito (0 erros) e build de produção aprovado no ambiente Bun.

**Estado da Fase 58:** implementação e homologação técnica automatizada concluídas com sucesso no commit `b40ccf4c`. No ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (17/17), a suíte completa passou (663/663 testes em 109 arquivos) e o build de produção foi aprovado. O catálogo oficial passou a reconhecer o envio setorial parcial, o detalhe oferece acesso à trilha de tramitação e às datas persistidas, e o resumo 360° preserva a aprovação formal enquanto mantém a contagem de pendências secundárias. Permanecem preservados banco, migrations, RLS, triggers, RPCs, mutations, payloads, permissões, autosave serial e Folha Financeira. A Fase 44 E2E e as conferências operacionais de campo continuam separadas e não bloqueiam este encerramento técnico.

## Fase 59 — Gestão Integrada de Pendências e Retificações das Folhas

**Objetivo:** conectar o parecer de devolução do RH à localização dos profissionais apontados, à correção na grade, ao reenvio seguro e à atualização das visões operacionais.

- [x] Auditar o painel de retificações, os estados de Efetivos/Contratados, a fila serial de autosave, o detalhe legado e as fontes atual/legada de histórico.
- [x] Exibir no cartão da folha devolvida o motivo registrado pelo RH, o setor afetado e o quantitativo de profissionais/linhas apontadas.
- [x] Disponibilizar nos banners de retificação das duas grades o filtro de profissionais com apontamentos em um clique, mantendo o destaque e o motivo legível em cada linha.
- [x] Permitir no detalhe legado o reenvio de folhas devolvidas/com pendências, com flush e confirmação da persistência antes da transição de status.
- [x] Exibir no detalhe a justificativa mais recente da devolução quando disponível.
- [x] Completar a trilha com devolução, reenvio, nova análise e decisão subsequente, preservando fallback do histórico legado.
- [x] Coordenar a invalidação das chaves reais de folha, competência, linhas de retificação e Central de Aprovações.
- [x] Adicionar testes para identificação de apontamentos, normalização de justificativas, rótulos de tramitação e exibição do motivo no painel.
- [x] Confirmar ausência de alterações em banco, migrations, RLS, triggers, RPCs, grants, permissões, escopo, payloads e regras de aprovação.
- [x] Executar Vitest focado (20/20), suíte completa (666/666 em 109 arquivos), TypeScript estrito (0 erros) e build de produção aprovado no ambiente Bun.

**Estado da Fase 59:** implementação e homologação técnica automatizada concluídas com sucesso no commit `8f1bc462`. No ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (20/20), a suíte completa passou (666/666 testes em 109 arquivos) e o build de produção foi aprovado. A gestão de pendências agora conecta justificativa do RH, filtro direto na grade, reenvio seguro e trilha de tramitação sem alterar banco de dados, RLS, permissões, autosave serial ou regras financeiras. A Fase 44 E2E e as conferências operacionais de campo continuam separadas e não bloqueiam este encerramento técnico.


## Fase 60 — Revisão Assistida e Agilidade na Correção das Folhas

**Objetivo:** reduzir o tempo de localização e conferência dos apontamentos devolvidos pelo RH e tornar explícito o progresso das correções confirmadas, sem mudar a tramitação existente.

- [x] Auditar as grades de Efetivos e Contratados, o rastreamento _dirty, a fila serial de autosave, os diálogos de envio e a navegação já existente.
- [x] Reutilizar o foco da linha e adicionar navegação circular Anterior/Próxima entre apontamentos atualmente visíveis, com rolagem suave e foco na primeira célula editável.
- [x] Manter um conjunto local de linhas revisadas por contexto/sessão; uma linha só é considerada revisada quando o snapshot daquela edição é confirmado pelo servidor. O estado visual de autosave pendente continua separado.
- [x] Exibir "Pendente de ajuste" e "Revisada" nas linhas apontadas e informar o progresso da retificação no banner.
- [x] Acrescentar ao diálogo atual de reenvio o alerta não bloqueante sobre profissionais apontados sem alteração confirmada; a unidade continua podendo prosseguir conscientemente.
- [x] Adicionar testes unitários para cálculo do progresso e navegação circular entre pendências.
- [x] Preservar debounce de 300 ms, fila serial, persistência sequencial, retry/contingência, queries e payloads; nenhuma alteração em banco, migrations, RLS, triggers, RPCs, grants, permissões, useUnitScope() ou regras financeiras.
- [x] Executar no ambiente Bun os testes focados, a suíte completa, TypeScript estrito e build de produção; a Fase 44 E2E e as conferências operacionais continuam separadas e não bloqueiam esta entrega.

**Estado da Fase 60:** implementação e homologação técnica automatizada concluídas com sucesso no commit `91959ec5`. No ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (18/18 em `frequencia-retificacao` e 10/10 em `grid-tools`), a suíte completa passou (671/671 testes em 109 arquivos) e o build de produção foi aprovado. A revisão assistida adicionou navegação circular suave entre pendências, indicador de progresso em tempo real e alerta preventivo no reenvio, mantendo o autosave serial (debounce 300 ms), permissões e regras financeiras intactos. A Fase 44 E2E e as conferências operacionais de campo permanecem independentes e registradas.

## Fase 61 — Acompanhamento Inteligente do Ciclo de Retificações

**Objetivo:** manter no radar operacional as folhas que já passaram por devolução, acompanhando a correção, o reenvio, a nova análise e a aprovação final sem criar status ou alterar a tramitação existente.

- [x] Auditar a consulta de frequências, o escopo já aplicado por useUnitScope(), a rota de detalhe e as fontes frequencia_historico / frequencia_aprovacoes.
- [x] Consultar o histórico apenas para IDs de folhas pertencentes à competência e ao contexto de unidade/setor/filtro já aplicado na tela.
- [x] Priorizar o histórico novo e utilizar o fallback legado somente para folhas sem registros na tabela nova ou quando a consulta nova falhar.
- [x] Classificar de forma pura os quatro estágios: aguardando correção, reenviada/aguardando RH, nova devolução e retificação concluída; folhas sem devolução prévia não entram no ciclo.
- [x] Manter no painel /frequencias as folhas reenviadas e aprovadas, com KPIs por etapa, filtros rápidos e última movimentação (rótulo, data e autor quando registrados).
- [x] Direcionar folhas em correção para a grade existente e folhas reenviadas/aprovadas para o detalhe /frequencias/$id, com ações contextuais.
- [x] Preservar os motivos registrados pelo RH, o status formal e o tratamento de carregamento/erro; disponibilizar nova tentativa para falha na consulta do histórico.
- [x] Adicionar testes unitários de classificação e testes de interface para indicadores, filtros, novas devoluções, acompanhamento e folhas aprovadas.
- [x] Não alterar tabelas, colunas, migrations, RLS, triggers, RPCs, grants, permissões, useUnitScope(), mutations, payloads, autosave serial/debounce de 300 ms, contingência ou regras financeiras.
- [x] Executar no ambiente Bun os testes focados (34/34), a suíte completa (680/680 em 109 arquivos), TypeScript estrito (0 erros) e build de produção aprovado. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam esta entrega.

**Estado da Fase 61:** implementação e homologação técnica automatizada concluídas com sucesso. No ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (23/23 em frequencia-retificacao e 11/11 em RetificacoesOverview), a suíte completa passou (680/680 testes em 109 arquivos) e o build de produção foi aprovado. O painel agora acompanha os quatro estágios do ciclo de retificações com indicadores, filtros e rastreabilidade da última movimentação sem alterar banco de dados, RLS, permissões, autosave serial ou regras financeiras. A Fase 44 E2E e as conferências operacionais de campo continuam separadas e não bloqueiam este encerramento técnico.

## Fase 62 — Fila Inteligente de Reanálise do RH

**Objetivo:** destacar folhas reenviadas após devolução, apresentar a data do último reenvio e o tempo de espera do RH, priorizando as mais antigas sem criar status ou alterar decisões.

- [x] Auditar a Central de Aprovações, a consolidação por unidade, a sequência de próxima análise e as fontes atual/legada do histórico.
- [x] Consultar o histórico somente para IDs de folhas pendentes já pertencentes à competência e ao escopo carregado pela Central de Aprovações.
- [x] Identificar reenvios apenas quando houver devolução anterior seguida de novo envio; primeiro envio e folhas fora da fila pendente não entram na visão.
- [x] Aplicar fallback para `frequencia_aprovacoes` quando a folha não possuir evento no histórico novo ou quando a consulta moderna falhar.
- [x] Adicionar indicador/atalho "Reenvios aguardando RH", com contagem baseada no histórico e filtro de fila, sem introduzir status de tramitação.
- [x] Exibir data do reenvio e tempo decorrido, ordenar do maior tempo de espera para o menor e alinhar a ação "Aprovar e abrir próxima folha" à mesma ordem.
- [x] Em envios consolidados, priorizar o conjunto somente quando todas as folhas físicas que o compõem tiverem histórico de devolução e reenvio; preservar os grupos e suas decisões.
- [x] Manter a listagem geral disponível e desabilitar a priorização enquanto o histórico estiver carregando ou indisponível, com nova tentativa.
- [x] Adicionar testes unitários para ciclo de devolução/reenvio, não classificação do primeiro envio, reenvio mais recente, fallback de data, ordenação, próxima folha e tempo de espera; teste de interface do filtro.
- [x] Preservar filtros existentes, paginação, ações individuais/conjuntas, trilha de auditoria, Master/Gestor e escopo atual; nenhuma alteração em banco, migrations, RLS, RPCs, permissões, autosave ou regras financeiras.
- [x] Executar e aprovar no ambiente Bun do proprietário: TypeScript estrito (0 erros), testes focados (`review-queue.test.ts` + `FiltrosAprovacoes.test.tsx`: 13/13), suíte completa (688/688 em 109 arquivos) e build de produção aprovado.

**Estado da Fase 62:** implementação e homologação técnica automatizada concluídas com sucesso (commits `29e71c2c`, `402322ba`, `1106f284` e `a3ab5883`). Conforme validação executada pelo proprietário no ambiente Bun, o TypeScript estrito terminou com 0 erros, os testes focados passaram (13/13), a suíte completa passou (688/688 testes em 109 arquivos) e o build de produção foi aprovado. A fila inteligente identifica reenvios comprovados após devolução, apresenta o tempo de espera e prioriza os mais antigos, preservando a tramitação existente. Não houve alteração em tabelas, migrations, RLS, RPCs, permissões, autosave, regras de aprovação ou cálculos financeiros. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam este encerramento técnico.

## Fase 63 — Indicadores do Ciclo de Retificações

**Objetivo:** medir o tempo entre devolução e reenvio e identificar unidades/setores com maior frequência de devoluções usando eventos persistidos e folhas da competência/escopo atual.

- [x] Auditar painel, classificação dos estágios e consulta histórica nova/legada já limitada pelo contexto.
- [x] Implementar cálculo puro por folha física, pareando cada devolução ao primeiro reenvio posterior e contando folhas devolvidas, reenviadas e aguardando reenvio.
- [x] Calcular média e mediana em dias corridos somente com pares de timestamps válidos e duração não negativa.
- [x] Agrupar devoluções por unidade e setor, sem duplicar folhas físicas, apresentando os cinco maiores grupos.
- [x] Integrar indicadores ao painel existente sem alterar filtros, histórico ou navegação.
- [x] Adicionar testes para ciclos múltiplos, incompletos, datas inválidas, agrupamentos e isolamento do conjunto escopado.
- [x] Preservar banco, migrations, RLS, triggers, RPCs, grants, permissões, useUnitScope(), autosave, mutations, payloads e cálculos financeiros.
- [x] Validação automatizada no ambiente Bun no commit `84b41966`: testes focados (`retificacao-indicadores` + `RetificacoesOverview`) aprovados; conjunto focado das Fases 63–66 (quatro módulos + painel) 30/30; TypeScript estrito (`tsc --noEmit`) 0 erros; suíte completa 711/711 em 114 arquivos; build de produção aprovado.

**Estado da Fase 63:** implementação e homologação técnica automatizada concluídas. No commit `84b41966`, a validação focada conjunta das Fases 63–66 passou (30/30); o TypeScript estrito terminou com 0 erros, a suíte completa passou (711/711 em 114 arquivos) e o build de produção foi aprovado. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam este encerramento técnico.


## Fase 64 — Indicadores de Tempo de Análise do RH após o Reenvio

**Objetivo:** complementar o acompanhamento das retificações medindo o intervalo entre o reenvio confirmado pela unidade e a próxima decisão do RH, além de tornar visível a espera ainda aberta, sem estabelecer metas ou alterar a tramitação.

- [x] Auditar o histórico já consultado e a classificação atual das folhas no contexto de competência/unidade/setor.
- [x] Implementar cálculo puro por folha, reconhecendo somente reenvios precedidos por devolução e pareando cada reenvio à próxima aprovação ou nova devolução.
- [x] Evitar dupla contagem da sequência `enviada` → `em_analise`; preservar o timestamp inicial do reenvio.
- [x] Calcular quantidade de ciclos analisados, média/mediana em dias corridos, quantidade aguardando decisão e maior espera atual, usando somente timestamps válidos e não negativos.
- [x] Integrar os indicadores ao painel existente, mantendo o fallback de data já exibido para folhas reenviadas sem evento específico disponível.
- [x] Adicionar testes unitários para ciclos concluídos, nova devolução, espera em aberto, primeiro envio, múltiplas transições, datas inválidas/negativas, fallback e isolamento do escopo; adicionar teste visual do painel.
- [x] Preservar consultas, filtros, navegação, useUnitScope(), permissões Master/Gestor/Diretor, status, decisões, payloads, autosave, banco, migrations, RLS, triggers, RPCs, grants e cálculos financeiros.
- [x] Validação automatizada no ambiente Bun no commit `84b41966`: testes focados (`retificacao-tempo-analise` + `RetificacoesOverview`) aprovados; conjunto focado das Fases 63–66 (quatro módulos + painel) 30/30; TypeScript estrito (`tsc --noEmit`) 0 erros; suíte completa 711/711 em 114 arquivos; build de produção aprovado.

**Estado da Fase 64:** implementação e homologação técnica automatizada concluídas no commit `84b41966`; o conjunto focado das Fases 63–66 passou (30/30), o TypeScript estrito terminou com 0 erros, a suíte completa passou (711/711 em 114 arquivos) e o build de produção foi aprovado. Os indicadores medem somente tempos observados no histórico e não criam SLA, bloqueios ou novas regras. A Fase 44 E2E e as conferências operacionais continuam independentes e não bloqueiam este encerramento técnico.


## Fase 65 — Indicadores Proporcionais de Devolução e Qualidade das Retificações

**Objetivo:** complementar os indicadores de tempo das Fases 63 e 64 com percentuais de folhas devolvidas em relação às folhas efetivamente enviadas ao RH, apresentados junto do volume para comparação contextual.

- [x] Auditar os status persistidos de folhas enviadas, em análise, aprovadas, devolvidas, com pendências e rejeitadas, além dos filtros atuais de competência, unidade, setor e tipo.
- [x] Considerar como denominador somente folhas com evidência de envio ao RH; excluir rascunhos e folhas não iniciadas. Incluir envios parciais já registrados e decisões finais já existentes.
- [x] Contar no numerador cada folha física com ao menos um evento real de devolução (`devolvida` ou `com_pendencias`), sem duplicar ciclos repetidos.
- [x] Calcular taxa geral e proporções por unidade, setor e tipo (Efetivos/Contratados), exibindo numerador e denominador junto do percentual.
- [x] Ordenar grupos por percentual e volume, sem esconder o tamanho da amostra; tratar grupos sem setor e ausência de denominador sem divisão por zero.
- [x] Integrar os indicadores ao painel existente, sem criar páginas, janelas, menus, botões ou novos fluxos.
- [x] Adicionar testes para denominadores, eventos duplicados, isolamento do escopo, agrupamentos, tipos e estado sem folhas enviadas; teste de interface do painel.
- [x] Preservar consultas de negócio já existentes, unidade/competência/setor/tipo selecionados, useUnitScope(), permissões Master/Gestor/Diretor, status, mutations, autosave, banco, migrations, RLS, triggers, RPCs, grants e cálculos financeiros.
- [x] Validação automatizada no ambiente Bun no commit `84b41966`: testes focados (`retificacao-proporcoes` + `RetificacoesOverview`) aprovados; conjunto focado das Fases 63–66 (quatro módulos + painel) 30/30; TypeScript estrito (`tsc --noEmit`) 0 erros; suíte completa 711/711 em 114 arquivos; build de produção aprovado.

**Estado da Fase 65:** implementação e homologação técnica automatizada concluídas no commit `84b41966`; o conjunto focado das Fases 63–66 passou (30/30), o TypeScript estrito terminou com 0 erros, a suíte completa passou (711/711 em 114 arquivos) e o build de produção foi aprovado. Os indicadores proporcionais permanecem integrados ao painel atual, com volumes e denominadores explícitos; não foram criados status nem alteradas decisões ou persistência. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam este encerramento técnico.


## Fase 66 — Evolução Histórica e Comparação entre Competências

**Objetivo:** apresentar uma leitura temporal da qualidade das retificações, comparando até seis competências no contexto selecionado, sem criar novas páginas ou alterar fluxos operacionais.

- [x] Auditar a origem das competências, folhas físicas, vínculos de unidade e histórico novo/legado já utilizado pelo módulo.
- [x] Consultar até seis competências até a selecionada, restringindo os vínculos ao mesmo escopo autorizado de unidade e respeitando unidade, setor, busca e tipo escolhidos.
- [x] Comparar em cada competência folhas enviadas, folhas devolvidas, taxa proporcional, variação em pontos percentuais e volume absoluto.
- [x] Comparar tempos médios observados entre devolução e reenvio e entre reenvio e decisão do RH, somente com pares de datas válidos.
- [x] Integrar a série histórica ao painel existente, com estados separados de carregamento, erro e ausência de dados; sem nova página, janela, menu ou fluxo.
- [x] Adicionar testes unitários para taxa/volume por competência, tempos, variação em pontos percentuais, ausência de denominador e isolamento por competência; adicionar testes de interface.
- [x] Preservar consultas operacionais atuais, filtros, permissões Master/Gestor/Diretor, useUnitScope(), RLS, banco, migrations, triggers, RPCs, grants, mutations, autosave, aprovação, retificação e cálculos financeiros.
- [x] Validação automatizada no ambiente Bun no commit `84b41966`: conjunto focado das Fases 63–66 (`retificacao-indicadores`, `retificacao-tempo-analise`, `retificacao-proporcoes`, `retificacao-evolucao` + `RetificacoesOverview`) aprovado em 30/30; TypeScript estrito (`tsc --noEmit`) 0 erros; suíte completa 711/711 em 114 arquivos; build de produção aprovado.

**Estado da Fase 66:** implementação e homologação técnica automatizada concluídas (commits `9f992306`, `042de6d1` e `87e4c269`). Na validação conjunta executada pelo proprietário no ambiente Bun, os módulos das Fases 63–66 e o painel passaram (30/30) no commit `84b41966`; o TypeScript estrito terminou com 0 erros, a suíte completa passou (711/711 testes em 114 arquivos) e o build de produção foi aprovado. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam este encerramento técnico.

## Fase 67 — Análise de Tendências e Recorrência das Retificações

**Objetivo:** transformar a série histórica da Fase 66 em uma leitura gerencial descritiva, identificando a direção dos indicadores e contextos com devoluções repetidas, sem criar metas, SLA, novos status ou regras de tramitação.

- [x] Reutilizar exclusivamente as até seis competências e os eventos históricos já limitados por useUnitScope(), unidade, setor, busca e tipo selecionados.
- [x] Comparar a direção da taxa proporcional de devolução, do tempo médio de correção e do tempo médio de análise do RH entre períodos com dados válidos; classificar como melhora, piora, estabilidade ou dados insuficientes, com tolerância explícita.
- [x] Identificar recorrência por unidade e setor somente quando houver devolução real em pelo menos duas competências distintas; contar cada folha física uma vez e manter volumes, denominadores e percentuais visíveis.
- [x] Integrar o resumo "Tendência do período" ao painel existente, sem nova página, janela, rota, menu, consulta de negócio fora do conjunto já carregado ou fluxo operacional.
- [x] Preservar Master/Gestor/Diretor, useUnitScope(), permissões, filtros, status, mutations, payloads, autosave e cálculos financeiros; nenhuma alteração em banco, migrations, RLS, triggers ou RPCs.
- [x] Validação automatizada no ambiente Bun no commit `84b41966`: testes focados da análise e do painel 21/21; TypeScript estrito (`tsc --noEmit`) 0 erros; suíte completa 711/711 em 114 arquivos; build de produção aprovado.

**Estado da Fase 67:** implementação e homologação técnica automatizada concluídas nos commits `3ecccdb4`, `6ebb6025` e `84b41966`. No commit `84b41966`, os testes focados da análise e do painel passaram (21/21), o TypeScript estrito terminou com 0 erros, a suíte completa passou (711/711 testes em 114 arquivos) e o build de produção foi aprovado. A análise reaproveita a série histórica e os eventos das Fases 66, identifica tendências sem inferir metas e só chama recorrência quando há devoluções em pelo menos duas competências distintas. Os resultados exibem amostras, denominadores e volumes e permanecem restritos ao contexto já autorizado e aos filtros atuais. A Fase 44 E2E e as conferências operacionais permanecem independentes e não bloqueiam este encerramento técnico.
