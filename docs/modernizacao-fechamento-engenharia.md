# Fechamento de engenharia da modernização

Repositório: `artemiosds/gestaosaude-sms`, branch `main`.
Base desta revisão: `1ac6e2db644bcacac93e3b73f8c6f2a5390f31d8`.

## Correções de encerramento

### Permissões

Os testes anteriores chamavam `auth.getUser()` sem uma sessão e aguardavam permissões que nunca seriam consultadas. A nova fixture simula a resposta de usuário autenticado na fronteira do SDK, mantém a chamada REST de permissões interceptada por MSW e verifica os caminhos JWT, fallback, lista vazia e erro. Não se aumentou timeout nem se removeu a exigência de autenticação.

Foi corrigida também a apresentação de erro do fallback: uma falha do RPC não é mais apresentada como sucesso. O cache de permissões do RPC é separado pelo ID do usuário e não é utilizado sem usuário validado. As regras de autorização, os códigos de permissões e a validação no servidor não foram ampliados.

### Exportação HMO/HMSDS

Os calculadores já consolidavam plantão + sobreaviso no campo `plantao`. Os exportadores somavam `sobreaviso` novamente, tornando a célula e suas fórmulas inconsistentes com o cálculo exibido. A exportação agora usa o consolidado uma única vez. As descrições foram alinhadas às fórmulas de total já existentes.

Foram preservadas as expectativas originais de R$ 400 para plantão 300 + sobreaviso 100, bruto 4.100 e total final dos respectivos modelos. Acrescentaram-se casos com zero, apenas um dos componentes, decimais, fórmula viva e saída numérica. Os calculadores de bruto, ISS, incentivo e os contratos de armazenamento não foram alterados. Não se recalcularam importações nem arquivos históricos.

### Instalação e verificação contínua

O lockfile estava divergente de package.json em seis especificações de dependências, incluindo docx ausente. Foi regenerado pelo npm. A instalação limpa também revelou a ausência de declaração explícita de react-is, exigido pelo Recharts; adicionou-se react-is 17.0.2 a package.json, a mesma versão já utilizada no ambiente anterior. Nenhuma outra especificação do manifesto foi alterada. As versões dos pacotes já instalados foram comparadas ao novo lockfile: nenhuma diferença de versão nesses pacotes; entradas adicionais incluem dependências opcionais de outras plataformas.

Em um checkout separado, sem node_modules anterior, foi executado `npm ci --no-audit --no-fund --legacy-peer-deps`, seguido de testes, TypeScript e build. O workflow existente passa a utilizar esse comando e cobre qualquer mudança em src, scripts, manifestos e configurações, além de pull requests. Ele continua sem credenciais do banco e com permissão de leitura do repositório. Atualizar o workflow não equivale a declarar uma execução remota aprovada antes de consultar seu resultado.

## Matriz das fases entregues

| Fases | Entrega de código | Evidência no repositório |
| --- | --- | --- |
| 1–3 | Inventário, navegação, Central de Comando | modernizacao-fases-01-03.md; testes de atalhos e resumo |
| 4–6 | Autosave, gestão integrada, grades e colagem conferida | modernizacao-fases-04-06.md; testes de fila, contingência, navegação e paste |
| 7–9 | Modais, aprovação e pendências | modernizacao-fases-07-09.md; navegação confirmada, patches e sequência de revisão |
| 10–12 | Competências, RH/estrutura e Piso | modernizacao-fases-10-12.md; TypeScript, build e regressões |
| 13–14 | PDF compacto opcional, relatórios, teclado e desempenho | modernizacao-fases-13-15.md; PDF real com dados sintéticos, reservas e debounce |
| 15 | Validação automatizada e instalação limpa | resultados abaixo; homologação autenticada permanece condicionada ao acesso |

## Resultado verificável desta revisão

- Testes focados iniciais: 35 aprovados, eliminando as cinco falhas anteriores sem afrouxar expectativas.
- Matriz adicional das ações de aprovação: 8 testes aprovados. São capacidades sintéticas dos perfis, não sessões reais de produção.
- Suíte completa no checkout limpo: 396 testes aprovados em 69 arquivos, zero falhas.
- TypeScript no checkout limpo: aprovado.
- Build de produção no checkout limpo: aprovado.
- Instalação limpa pelo lockfile: aprovada.
- Ambiente local: Node 24.24.0. A execução remota em Node 22 do fechamento d901664 foi consultada e terminou com sucesso: https://github.com/artemiosds/gestaosaude-sms/actions/runs/48702939324.

A matriz adicional verifica ausência de decisão automática, contexto consolidado preservado, Diretor sem botões de gestão quando não autorizado, folhas em estados finais/devolvidos e bloqueio offline. A suíte completa inclui as regressões existentes de retificação após prazo, edição administrativa de aprovada, isolamento de setor, histórico financeiro, fila serial, contingência e impressão.

## Limites que não podem ser omitidos

Nenhuma migration, alteração de tabela, política RLS, trigger, enum, função SQL ou edição de lançamentos reais foi feita. Nenhuma aprovação, devolução, importação ou envio de comunicação foi disparado em produção nos testes.

A sessão Master ficou disponível na conferência posterior do preview. Foram consultadas competências, visão geral e grades de Efetivos/Contratados, Central de Aprovações, Piso, Unidades, RH, Pendências e Relatórios Gerenciais. A largura da página permaneceu contida em 390, 768 e 1536 px nas telas medidas; tabelas conservam sua rolagem interna. Busca de competência e unidade, busca de relatórios e atalhos do Piso responderam. O modal profissional avançou e retornou sem alteração de lançamentos e permaneceu rolável dentro da janela.

A revisão detectou e corrigiu um override antigo que mantinha cartões .rounded-lg.border.bg-card brancos no tema escuro, a busca de unidades estreita no celular e a indicação genérica de somente leitura para o Master já autorizado a editar aprovada. São ajustes de apresentação: não concedem permissão nem modificam a lógica de aprovação/reabertura.

O acesso a /setores retornou à página inicial na sessão observada e o atalho não estava visível no escopo de permissões; não houve tentativa de contornar o controle. Setores não foi considerado homologado nessa sessão. Gestor e Diretor foram cobertos por testes de capacidades e regras existentes, não por login de outras pessoas. Não se declarou validação de escrita em produção, concorrência entre duas sessões nem aprovação operacional irrestrita.

Os achados de banco e concorrência entre sessões da auditoria prévia não foram apagados do histórico nem considerados corrigidos por esta modernização. A restrição de não alterar banco foi mantida. Este documento comprova o fechamento de implementação e validação automatizada, sem declarar aprovação irrestrita de segurança ou operação de produção.

## Atualização após integração dos PRs de Modernização — 11/12/2026

A sequência de integração na `main` foi concluída por três PRs revisáveis:

| PR | Escopo | Commit de integração |
| --- | --- | --- |
| #3 | Fases 1–3: menu centralizado e indicadores de folhas no painel | `ebe02006fda3f0c05b85792fe58390626cdc123a` |
| #4 | Fases 4–6: contexto único de frequências e troca segura entre abas | `0f018181e6a3bacd8687968e843fb5c1318d7e0a` |
| #5 | Complementos das fases 10–12: competências, RH e otimização do Piso | `7a245cec16ffc5e37ff1cddad56f78921c90ddb2` |

No HEAD final do PR #5 (`43965a241760f7b9f10dbab0e124a53d709a0767`), o workflow remoto concluiu com sucesso: instalação pelo lockfile, regressões críticas (113 testes), compilação de produção, suíte completa (420 testes em 73 arquivos) e TypeScript. A revisão Codex do mesmo commit foi concluída sem achados e sem threads pendentes.

Após o squash, o workflow de `push` da `main` (run #39, `48804754960`) também concluiu com sucesso em todas as etapas.

O código de PDF compacto, navegação por teclado, modal rolável, paginação acessível e debounce da busca de unidades já estava presente na `main` antes do PR #5; sua preservação foi conferida no código e nos testes existentes. O PR #5 complementou os filtros do Piso/Profissionais e a área de RH, sem duplicar esses componentes.

Este registro comprova integração no repositório e validação automatizada do HEAD do PR. Não representa deploy nem homologação autenticada de todos os perfis em produção. O preview, a sessão operacional Master/Gestor/Diretor, concorrência entre sessões e integrações externas continuam sujeitos às limitações e pendências descritas neste documento. Nenhuma alteração de schema, política RLS, RPC, trigger ou lançamento real foi executada no PR #5.



## Revisão complementar — indicadores de força de trabalho (14/12/2026)

- Os filtros analíticos e os relatórios gerenciais usam o mesmo predicado de precedência situacao_funcional → status, incluindo campo nulo ou vazio.
- A definição de Ativos permanece exercício + férias + licença-prêmio; Disponível para Escala é somente exercício pleno.
- Disposição passa a compor Afastados e Exoneração a Pedido passa a compor Desligados.
- A Sala de Situação separa licença-prêmio das licenças que suspendem o exercício e apresenta Férias / Licença-Prêmio no indicador correspondente.
- A Distribuição por Setor filtra os profissionais com a regra institucional antes de calcular cobertura, ocupação, setores vazios e ausência de setor; a agregação por unidade usa o mesmo conjunto filtrado e o cálculo é memorizado.
- Nenhuma migration, tabela, RPC, RLS ou escrita de dados foi feita. As consultas continuam sujeitas ao escopo/permissões existentes.
- Testes específicos adicionados/ajustados: normalização com acentos e espaços, fallback, filtros compostos, vínculos ativos, afastamentos, desligamentos e contagens inválidas. O CI deste commit ainda deve ser consultado antes de declarar a verificação final aprovada.


## Revisão complementar — sincronização de aprovação por linha e auditoria de Outubro/2026 (14/12/2026)

- A sincronização da folha Efetivos agora lê `status_linha`, `analisado_em`, `analisado_por`, `aprovada_em` e `aprovada_por` antes de atualizar o cabeçalho.
- Quando todas as linhas estiverem aprovadas, o cabeçalho pode acompanhar a decisão e preencher data/autor ausentes com o carimbo real mais recente das linhas; carimbos existentes no cabeçalho têm precedência. Sem carimbos nas linhas, não são inventados data ou autor.
- O bloqueio de retificação foi mantido; não houve mudança de schema, RPC, tabela, trigger, RLS ou escrita de dados reais.
- Helpers e testes: `src/lib/frequencia-aprovacao-metadata.ts` e `.test.ts`; testes cobrem promoção, preservação de carimbos, conjunto incompleto, retificação e legado sem carimbo.
- A auditoria da Vigilância Sanitária 10/2026 foi feita somente com SELECT e documentada em `docs/auditoria-vigilancia-sanitaria-2026-10.md`. Foram identificadas divergências em cabeçalhos/linhas e dois profissionais repetidos entre folhas Geral e Diretoria. Não foi executada correção histórica, reabertura, reenvio ou aprovação no banco.
- A validação automática do HEAD da correção continua em execução; não declarar TypeScript ou CI aprovados até a etapa final retornar sucesso.


## Revisão complementar — padronização dos últimos cartões KPI (14/12/2026)

- Os indicadores de Pendentes de Assinatura, Importação do Piso, Auditoria Gerencial, Estatísticas do HSM Expert e assistente de importação do Piso delegam ao componente compartilhado `src/components/shared/KpiCard.tsx`.
- Os cálculos, consultas, filtros, mutations, exportações e permissões desses módulos foram preservados. A consulta do painel de Assinaturas agora sinaliza carregamento nos cards.
- `KpiCard` permanece o padrão de apresentação dos painéis; gráficos, tendências, chips de status e barras de progresso continuam como componentes especializados.
- Não foi declarada homologação visual autenticada nesta atualização. O workflow remoto do HEAD `96c25441f1545c95944756295bb130f7af9a66af` está pendente/iniciando; consultar o resultado antes de registrar build/TypeScript aprovados para este conjunto.
