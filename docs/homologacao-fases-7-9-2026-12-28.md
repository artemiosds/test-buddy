# Homologação — Fases 7, 8 e 9 (28/12/2026)

Registro do que foi verificado por código/teste automatizado e do que continua
exigindo campo ou login real. Nada aqui substitui a conferência na tela
publicada com as contas de teste.

## Fase 7 — Relatórios com modelo salvo

Verificado:

- Migration aditiva `20261228210000_relatorio_modelos_usuario.sql` aplicada no
  banco: tabela nova `relatorio_modelos`, RLS forçada, policies somente
  SELECT/INSERT/UPDATE do próprio usuário, sem policy de DELETE (remover é
  exclusão lógica).
- Prova de RLS com sessão simulada em transação com rollback: dono vê o
  modelo (1), outro usuário não vê (0), inserir em nome de outro é bloqueado
  (42501). Produção ficou com 0 modelos; contagens profissionais/folhas/
  pendências intactas (972/360/106).
- Lógica pura testada (`relatorios-modelos.test.ts`, 6 casos): sanitização de
  configuração inválida, colunas conhecidas na ordem da tela, usuário restrito
  não abre unidade fora do escopo pelo modelo, GESTOR amplo sem restrição não
  é cortado, gerar exige `relatorio.exportar`.
- Tela Relatórios: barra "Meus modelos" (salvar/aplicar/gerar/remover),
  colunas CSV/Excel selecionáveis, formato CSV/XLSX/PDF ABNT no modelo.
  Sem a tabela no ambiente, guarda no navegador na chave do próprio usuário
  e avisa na tela.

Pendente de campo/login:

- Publicar pelo Lovable e conferir logado: salvar modelo, sair e entrar,
  aplicar, gerar CSV/XLSX/PDF com um clique, remover.
- Conferir com perfil restrito a uma unidade que modelo de outra unidade é
  ajustado com aviso, e sem `relatorio.exportar` o botão Gerar fica bloqueado.
- Regenerar os tipos do Supabase (`relatorio_modelos` ainda não está nos
  tipos gerados; o acesso está isolado em recorte tipado no componente).

## Fase 8 — Histórico de alterações em linguagem simples

Verificado:

- Lógica pura testada (`auditoria-linguagem-simples.test.ts`, 5 casos):
  frase quem/o quê/quando/onde, antes/depois simples, CPF e salário nunca na
  frase (valor oculto), autor ausente sinalizado, tabela nova humanizada.
- Áreas traduzidas a partir das tabelas reais da trilha (folhas de
  frequência, Piso, pendências, permissões, acessos etc.).
- Permissão inalterada: tela e consultas continuam exigindo
  `auditoria.visualizar` (CONSULTA segue sem acesso); detalhe técnico
  (tabela/registro/IP/JSON) recolhível no diálogo.

Pendente de campo/login:

- Publicar pelo Lovable e conferir logado como GESTOR/MASTER a leitura das
  frases com registros reais e o detalhe técnico recolhível.
- Confirmar com CONSULTA que `/auditoria` continua em "Acesso negado"
  (caso já coberto no E2E de perfis).

## Fase 9 — Homologação do roadmap sem usuário real

Verificado/automatizado nesta etapa:

- E2E já commitados conferidos (5 specs + auth/guard, sintaxe OK). Títulos
  desatualizados corrigidos após os nomes simples das telas:
  "Competências" → "Meses da folha (competências)" (3 specs) e, nas contas
  de teste não-master, "Relatórios (Secretaria)" → "Relatórios (Unidade)".
- E2E de perfis ganhou: GESTOR abre o Histórico de alterações em linguagem
  simples; barra "Meus modelos" visível em Relatórios (sem salvar nem baixar
  arquivo, mantendo o guard somente leitura).
- `vitest.config.ts` inclui `src/**/*.test.ts`: os testes novos das Fases 7
  e 8 entram na suíte normal. Rodados isolados com Bun: 11/11 aprovados.
- Site publicado respondeu HTTP 200 em `/auth` após cada push.

Continua exigindo campo, login ou ambiente completo:

- Rodar a suíte completa (`bun install && bun run build && bun run test`) e
  o TypeScript estrito num clone autenticado — aqui não há clone do repo
  privado nem `node_modules`; só sintaxe Bun e testes puros isolados.
- Rodar os E2E com as senhas das contas de teste no ambiente do executor
  (`E2E_BASE_URL` + `E2E_<PERFIL>_EMAIL/_PASSWORD`), contra a URL autorizada.
- Publicar pelo Lovable a cada entrega e conferir visualmente em tablet/PC
  (uso real) e celular: modelos de relatório, histórico simples, cards,
  painel de prazos, busca global e diálogo de envio da folha.
- Roteiro da Fase 43 ainda aberto: OP-34 a OP-42 com evidência, percurso
  Frequência → Aprovação → Retificação/Pendências → Histórico/Piso → RH,
  PDF A4 conferido fisicamente a 100%, indicadores RH conciliados com
  data/unidade/filtros idênticos e matriz de perfis por sessão real
  (positivos e negativos).
- Piso: provar diferença R$ 0,00 com os arquivos reais de um mês fechado
  (3 PDFs + 10 planilhas + modelo), que não estão neste ambiente.
- Decisões do gestor: prazo de análise de dez/2026 anterior ao de envio,
  prazo oficial do Piso, limiar de carga horária na conferência pré-envio e
  consolidação dos duplicados espelho de competências passadas.
