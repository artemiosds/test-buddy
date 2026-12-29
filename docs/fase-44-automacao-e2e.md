# Fase 44 — Automação Integrada de Testes E2E e Evidências

**Data de início:** 21/12/2026  
**Branch de trabalho:** `main`  
**Commit-base auditado:** `a43c2b0d3fca990c332d5d42995107c8a32b324a`  
**Estado:** auditoria estrutural aprofundada concluída; implementação do ambiente E2E bloqueada até definir a origem segura da configuração Supabase.

## 1. Objetivo

Substituir conferências manuais repetitivas por uma camada de testes automatizados que percorra a aplicação pelo navegador, utilize sessões autenticadas controladas, valide resultados observáveis e produza evidências reproduzíveis.

A automação complementa o Vitest: testes unitários verificam lógica isolada; E2E verifica a integração entre interface, sessão, rotas, serviços e respostas do sistema.

## 2. Auditoria do ambiente — resultado atualizado

A análise da `main` identificou:

- `package.json` contém Vitest, mas não declara `@playwright/test`, não possui scripts E2E e não possui configuração Playwright.
- `bun.lock` contém apenas referências opcionais a Playwright como peer de ferramentas Vitest; isso não significa que Playwright esteja instalado como dependência do projeto.
- Existe um script legado isolado `auditoria_assinaturas.py` que importa `playwright.async_api`. Ele abre uma URL local, opcionalmente injeta uma sessão recebida por variável de ambiente no localStorage e captura uma tela. Não é uma suíte E2E: não contém assertions, isolamento Supabase, matriz de perfis, fixtures, relatório ou proteção contra escrita em produção. Não será reutilizado para autenticação.
- O script legado aceita uma sessão serializada por variável de ambiente e a injeta no navegador. Essa abordagem não será adotada na nova suíte; credenciais e tokens não devem ser escritos em logs, screenshots, traces ou commits.
- `src/integrations/supabase/client.ts` é gerado e contém URL e chave pública fixas do projeto Supabase atual.
- `src/integrations/supabase/client.server.ts` lê `SUPABASE_URL` e chave de serviço do ambiente; `auth-middleware.ts` lê `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. Portanto, isolar apenas o navegador ou definir variáveis do Vitest não garante que todos os caminhos cliente/servidor apontem para a mesma instância de teste.
- `supabase/config.toml` identifica o projeto atual. Não há evidência, no repositório, de um segundo projeto Supabase de teste configurado.
- `vitest.config.ts` define `http://supabase.test` e chave fictícia somente no ambiente Vitest. Isso não substitui configuração de runtime para Playwright.
- `.github/workflows/operational-safety-ci.yml` permanece limitado a `workflow_dispatch`. A execução automática suspensa por decisão do proprietário será mantida.
- O fluxo `/auth` usa login por senha, consulta `get_my_user_context` e pode exigir MFA. A futura automação de perfis deverá autenticar pelo fluxo normal, sem claims simulados apresentados como prova de autorização real.

### Conclusão de segurança

**Ainda não é seguro executar jornadas autenticadas com escrita.** O cliente do navegador está fixado no projeto atual e o repositório não comprova uma instância Supabase de teste. Alterar somente variáveis de ambiente ou configurar Playwright não garante isolamento. Antes dos E2E autenticados, será necessário identificar e validar a fonte de configuração que gera os clientes Supabase e obter um projeto de teste separado, sem editar arquivos gerados diretamente.

## 3. Regras obrigatórias de segurança e preservação

1. Não usar folhas oficiais, profissionais reais ou dados pessoais para provocar falhas, aprovações, devoluções, retificações ou exclusões.
2. Não permitir escrita E2E na base de produção.
3. Usar projeto Supabase separado e contas próprias de teste para Master, Gestor, Diretor e Auditor. Credenciais devem vir de secrets/variáveis locais seguras, nunca do repositório.
4. Não gravar tokens, senhas, cookies, localStorage, CPF, CNS, nomes ou dados salariais em relatórios, screenshots, traces ou vídeos.
5. Não alterar regras de negócio, cálculos, autosave, tramitação, prazos, permissões, RLS, triggers, RPCs, grants, schema ou migrations para facilitar testes.
6. Não editar arquivos gerados. Rastrear primeiro a configuração de geração e todos os consumidores.
7. Manter execução serial por padrão (`workers: 1`), evitando concorrência e carga desnecessária.
8. Não reativar workflows automáticos do GitHub Actions nesta fase. Execução local/manual até autorização expressa diferente.
9. Testes com API simulada devem ser identificados como testes de interface; nunca apresentados como prova de autorização no servidor.

## 4. Entregas

### Entrega 1 — Isolamento do ambiente de testes

- [x] Auditar dependências, scripts, lockfiles, workflows, clientes Supabase e fluxo de login.
- [x] Identificar script Playwright legado e demonstrar que ele não oferece isolamento nem asserts E2E.
- [ ] Rastrear a fonte oficial de geração/configuração dos clientes Supabase.
- [ ] Obter e validar projeto Supabase exclusivo para testes, sem acesso aos dados municipais reais.
- [ ] Definir proteção fail-fast que bloqueie qualquer execução com escrita se a URL/projeto de runtime não corresponder ao ambiente de teste.
- [ ] Documentar preparação e limpeza de dados sintéticos com identificadores exclusivos.
- [ ] Definir fornecimento de contas e MFA de teste sem persistir credenciais no repositório.

### Entrega 2 — Estrutura Playwright

- [ ] Adicionar `@playwright/test` e atualizar os lockfiles de forma consistente.
- [ ] Criar configuração isolada, scripts `test:e2e` e `test:e2e:ui` quando aplicável.
- [ ] Configurar servidor de teste, timeouts explícitos, um worker inicial e captura de evidências somente em falha.
- [ ] Garantir que artefatos de autenticação e relatórios sejam ignorados pelo Git.

### Entrega 3 — Smoke tests e navegação

- [ ] Verificar carregamento de `/auth`, mensagens de erro, redirecionamento de rota protegida e erros de console.
- [ ] Verificar rotas centrais sem alterar dados.
- [ ] Separar testes de interface com API simulada de testes com backend autenticado real.

### Entrega 4 — Sessões reais e matriz de permissões

- [ ] Autenticar contas de teste pelo fluxo normal, incluindo MFA quando configurado.
- [ ] Verificar Master, Gestor, Diretor e Auditor em rotas, navegação, chamadas diretas e escopo de unidade.
- [ ] Testar acesso positivo dentro do escopo e negativo fora dele.
- [ ] Registrar divergências para análise independente; nenhuma correção automática de segurança será realizada.

### Entrega 5 — Jornadas integradas de negócio

Com registros sintéticos isolados, automatizar os fluxos aplicáveis:

- [ ] Frequência: lançamento, autosave, retorno à tela, contingência e anexos.
- [ ] Aprovações: pré-conferência, aprovação individual/em lote, devolução e histórico.
- [ ] Retificação e pendências: correção do registro devolvido, reenvio e preservação das folhas irmãs.
- [ ] Financeiro: leitura de snapshot e conferência histórica com fixtures preparadas.
- [ ] Piso da Enfermagem: importar, diagnosticar e validar arquivos sintéticos.
- [ ] RH: conferir indicadores com data, unidade e filtros iguais.
- [ ] PDF: gerar amostras pequenas e extensas e conferir paginação, conteúdo e integridade. Isso não será descrito como prova de impressão física.

### Entrega 6 — Relatórios e execução reproduzível

- [ ] Gerar relatório Playwright HTML e resultado legível (JUnit/JSON).
- [ ] Guardar screenshot/trace/vídeo somente em falha, com dados sintéticos e sem tokens.
- [ ] Emitir sumário com commit testado, ambiente, navegadores, cenários, aprovados, falhas e bloqueios.
- [ ] Documentar comando local/manual para repetir os testes.
- [ ] Manter GitHub Actions em execução manual, sem alterar a política atual.

## 5. Critérios de conclusão

A Fase 44 somente será concluída quando o ambiente estiver comprovadamente isolado; os fluxos E2E executarem pelo navegador com resultados verificáveis; a matriz de perfis usar sessões reais emitidas pelo login normal; os cenários negativos forem testados sem alterar regras; as jornadas utilizarem dados sintéticos; Vitest, TypeScript e build não apresentarem regressões; e relatórios reproduzíveis não expuserem dados sensíveis.

**Estado atual:** auditoria estrutural concluída. Ainda não foi instalada uma suíte formal `@playwright/test`, não foram executados E2E e nenhuma sessão real foi usada. A próxima implementação depende de resolver a origem segura da configuração Supabase e confirmar o ambiente de teste separado.
