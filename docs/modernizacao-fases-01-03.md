# Modernização — bloco 1 (fases 1 a 3)

Data: 10/12/2026. Repositório de entrega: `artemiosds/gestaosaude-sms`, branch `main`.
Base de análise: `e00ce4a185ab810dbbdd4720ff6042261f222e1a`.

## Escopo e preservação

Este bloco cobre preparação, navegação e apresentação da Central de Comando.
Não unifica a persistência das folhas nem altera aprovações, lançamentos,
cálculos, autenticação, políticas de acesso ou estrutura do banco.
Não contém migrations. Nenhum teste deve gravar no banco real.

## Fase 1 — inventário e preparação

Foram lidos o layout autenticado, suas permissões, o dashboard e seus componentes,
as grades de Efetivos/Contratados e seus handlers de salvamento, os fluxos de
aprovação/devolução, a recuperação local e as regras de status e competência.
O inventário abaixo registra os contratos a preservar neste bloco.

| Área | Contrato existente preservado |
|---|---|
| Menu | Todos os grupos, destinos, condições de visibilidade, seções, badges e acessos originais |
| Sessão | Guard, MFA, bloqueio de usuário, unidade ativa e logout |
| Layout | Menu recolhido, drawer mobile, breadcrumbs, tema, mural, notificações e assistente |
| Dashboard | KPIs, gráficos, aniversariantes, impressão e consultas atuais |
| Central de Comando | Escopo por secretaria/unidade, RLS, competência ativa, tratamento de erro e atualização manual |
| Resumo operacional | Prevalência da Geral sobre Setores e distinção entre envio e aprovação |
| Folhas | Filtros, campos, salvamento serial, confirmação, recuperação e envio |
| Aprovações | Decisão por linha/folha/setor, rejeição, devolução e reabertura |
| Exportações | PDF/Excel Oficial e Modelo Gestão-SMS, sem mudança neste bloco |

### Destinos do menu

Operação: `/`, `/analitico`, `/competencias`, `/frequencias`,
`/frequencia/contratados`, `/frequencia/efetivos`, `/piso-enfermagem`,
`/pendencias`, `/aprovacoes`, `/assinaturas`, `/documentos-emitidos`, `/notificacoes`.

Gestão da Saúde: `/gestao-rh`, `/profissionais`, `/unidades`, `/setores`, `/cargos-funcoes`.

Relatórios: `/relatorios`, `/relatorios-gerenciais`.

Administração: `/administracao`, `/usuarios`, `/configuracao`.

As rotas complementares acessadas por essas páginas continuam intactas.
O inventário detalhado dos demais módulos será refinado antes de cada bloco que os alterar.

## Fase 2 — menu e navegação

- Busca global com Ctrl/Cmd + K, teclado (setas/Enter/Esc) e pesquisa sem acentos.
- Filtro do menu passa a considerar também o grupo e a atualização das permissões.
- Favoritos (até 8) e acessos recentes (até 5; 3 exibidos no menu).
- Preferências locais por usuário; não há nova consulta nem escrita no Supabase.
- Caminhos armazenados são sempre resolvidos contra os itens atualmente permitidos.
- Histórico registra apenas o destino principal, sem identificadores de profissionais.
- Armazenamento bloqueado ou inválido não impede navegação.
- Rótulos atualizados para Gestão de Frequências e Central de Aprovações.
  A unificação das folhas pertence à fase 5; os acessos diretos permanecem.

## Fase 3 — Central de Comando

- Cards reorganizados, com unidade de contagem explícita e links conforme permissão.
- Acesso à competência consultada; análise abre a competência correta com filtro
  de folhas enviadas/em análise já suportado pela Central de Aprovações.
- Progresso de envio por unidade, sem confundir envio com aprovação.
- Ações prioritárias organizadas e horário da última consulta.
- Queries e função de resumo mantidas; nenhuma mutação nova.

## Validação de engenharia

- `npm run build`: aprovado.
- `npx tsc --noEmit`: aprovado.
- 38 regressões selecionadas de resumo, cobrança, status, autosave, contingência
  e edição administrativa: aprovadas.
- 6 testes novos de atalhos: aprovados, incluindo revogação de acesso, troca de
  usuário, armazenamento indisponível, caminhos não permitidos e Enter na busca.
- Suíte completa após o bloco: 340 aprovados, 5 falhas em 345 testes.
- As falhas são verificadas também na base sem as alterações: três timeouts em
  `use-permissions.test.tsx` e duas expectativas de importação HMO/HMSDS em
  `import-templates.test.ts`. Não foram alterados esses módulos financeiros ou
  suas expectativas para obter resultado artificialmente positivo.

Antes da alteração, foi conferida a interface publicada, com a sessão existente.
A conferência visual da versão nova depende da sincronização do preview após o commit.
O estado do Lovable consultado antes do commit informou falta de créditos;
isso não autoriza edição pelo Lovable nem comprova o estado de builds futuros.

## Próximos blocos

| Bloco | Fases |
|---|---|
| 2 | 4–6: proteção dos lançamentos, centralização das folhas e ergonomia |
| 3 | 7–9: modais, aprovações e retificações |
| 4 | 10–12: gestão por competência, RH/estrutura e Piso |
| 5 | 13–15: relatórios/impressão, revisão visual/desempenho e homologação |

Cada bloco deve reler o código atual, preservar os contratos, verificar o diff,
executar as validações aplicáveis, fazer commit na main e conferir os arquivos
gravados. Qualquer necessidade de alterar o banco deve ser apresentada antes,
para autorização específica.
