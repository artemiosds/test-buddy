# Fase 44 — E2E somente leitura

## Objetivo e estado

A estrutura E2E foi preparada para abrir a aplicação com uma sessão normal e consultar telas, sem permitir gravações em dados funcionais, trilha de auditoria da aplicação ou telemetria. Nesta Etapa 1, **nenhum teste E2E foi executado contra a produção**.

Toda spec deve importar `test` e `expect` de `./guard` (ou `../e2e/guard`, conforme a localização). O fixture automático instala o bloqueio no contexto do navegador antes das páginas e verifica o resultado ao final de cada teste.

## Configuração local

Defina explicitamente `E2E_BASE_URL` para a URL que foi autorizada para a execução. A configuração falha antes de iniciar se a variável estiver ausente ou não usar HTTP/HTTPS.

Instale o navegador uma vez:

```sh
bunx playwright install chromium
```

Credenciais são lidas somente das variáveis de ambiente:

- `E2E_MASTER_EMAIL` / `E2E_MASTER_PASSWORD`
- `E2E_GESTOR_EMAIL` / `E2E_GESTOR_PASSWORD`
- `E2E_DIRETOR_EMAIL` / `E2E_DIRETOR_PASSWORD`
- `E2E_AUDITOR_EMAIL` / `E2E_AUDITOR_PASSWORD`

Quando as variáveis de um perfil não estiverem definidas, o teste correspondente usa `test.skip` e informa somente os nomes ausentes. Não coloque valores em arquivos versionados, scripts, fixtures, relatórios ou comandos salvos no histórico do terminal.

Executar:

```sh
bun run test:e2e
```

A execução é serial (`workers: 1`), sem retries. O Playwright gera relatório HTML em `playwright-report/`; resultados e screenshots de falha ficam em `test-results/`. Traces e vídeos estão desabilitados. O helper de login limpa os campos de e-mail e senha logo após disparar o login e novamente ao sair da função.

## Política de rede do guard

O guard intercepta chamadas HTTP para `/rest/v1`, `/storage/v1`, `/functions/v1`, `/auth/v1` e `/realtime/v1`, além de conexões WebSocket Realtime. As exceções permitidas são fechadas:

- `GET /rest/v1/**` para recursos/tabelas e `GET /storage/v1/**`; qualquer `/rest/v1/rpc/*` exige POST e nome na allowlist (RPC por GET também é bloqueada);
- `POST /rest/v1/rpc/<nome>` apenas para `get_my_user_context`, `get_my_permissions`, `is_master` e `get_dashboard_monthly_evolution`;
- `POST /auth/v1/token?grant_type=password` para o login normal solicitado;
- `GET /auth/v1/user`, necessário porque a guarda autenticada chama `supabase.auth.getUser()`;
- `/realtime/v1/**` via HTTP: toda chamada efetiva é bloqueada com HTTP 403 `E2E_READ_ONLY_BLOCKED`; somente `OPTIONS` com `access-control-request-method` é permitido como preflight CORS;
- WebSocket em caminhos `/realtime/v1/...`: `context.routeWebSocket()` intercepta a conexão antes da criação das páginas, registra o método `WS` e fecha localmente com código `1008` e razão `E2E_READ_ONLY_BLOCKED`. O handler não encaminha a conexão ao Supabase;
- `OPTIONS` nas famílias HTTP protegidas somente como preflight CORS; a requisição efetiva passa pelo mesmo guard.

Qualquer chamada HTTP efetiva bloqueada nessas rotas é respondida localmente com HTTP 403 `E2E_READ_ONLY_BLOCKED`, sem encaminhamento ao servidor. O relatório anexo lista método e endpoint sanitizado, sem query string, fragmento, headers, corpo, senha, `apikey` ou tokens. Em Realtime, o endpoint WebSocket conhecido pode aparecer como `/realtime/v1/websocket`; demais caminhos são redigidos. Bloqueios HTTP e WebSocket Realtime são contabilizados por `blockedRealtimeCount()` e devem ser declarados com `expectBlockedRealtime(minimumCount)`; qualquer bloqueio não declarado faz o teste falhar.

### RPCs analisadas e retiradas da allowlist

A inspeção dos corpos instalados no banco confirmou que:

- `hsm_config_ler` executa `INSERT INTO hsm_config` e é bloqueada;
- `has_permission` e `mfa_exigido_nao_atendido` chamam `rls_cache_put`, que altera configuração transacional via `set_config`; por prudência, não são classificadas como RPCs puramente de leitura;
- `piso_extracao_config_ler` depende de `has_permission` e também fica bloqueada;
- `get_dashboard_summary` é uma leitura, mas não faz parte da lista explícita autorizada e permanece bloqueada.

O smoke da página inicial declara `get_dashboard_summary` como bloqueio de leitura conhecido. As únicas RPCs liberadas diretamente são as quatro listadas acima.

### Auditoria, telemetria e autenticação

- `log_client_action` é bloqueada: o login não cria o evento de auditoria da aplicação em `audit_log`.
- `track_uso` é bloqueada: a visita não cria evento em `uso_eventos`.
- O login normal pelo endpoint `POST /auth/v1/token?grant_type=password` é a exceção de autenticação expressamente solicitada. O serviço Supabase Auth precisa criar/atualizar sua sessão e pode atualizar metadados internos de autenticação. Portanto, tecnicamente, a garantia é **nenhuma gravação funcional, de auditoria da aplicação ou telemetria**; não é correto afirmar que o próprio subsistema Auth não persiste a sessão. Para uma execução sem qualquer mutação também no Auth, não seria possível autenticar pelo fluxo real.

## Regras operacionais obrigatórias

1. É proibido digitar em campos de negócio.
2. Não clicar em Salvar, Enviar, Aprovar, Devolver ou Excluir.
3. Não fazer upload nem substituir anexos.
4. Diálogos podem ser abertos somente para conferência e devem ser fechados com Cancelar ou Esc.
5. Não tentar contornar o guard, repetir uma chamada por outro canal ou chamar RPCs diretamente fora do navegador.
6. Não ampliar a allowlist sem nova auditoria do código e da definição instalada no banco.
7. Não ativar workflows do GitHub Actions; a execução permanece local/manual.
8. Nesta etapa, não executar o smoke contra a produção. A estrutura está preparada; a execução depende de autorização explícita e de contas de teste apropriadas.

## Limites conhecidos

O guard cobre as cinco famílias HTTP listadas acima e os WebSockets com caminho `/realtime/v1/...`. Isso não representa isolamento para conexões externas fora dessas rotas nem substitui testes com dados sintéticos em um projeto separado. Jornadas que precisem gravar devem permanecer fora desta suíte de produção e depender de um ambiente Supabase de testes.
