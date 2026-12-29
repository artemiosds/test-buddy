# Fase 44 — Entrega 1: Auditoria de isolamento e ferramentas

**Repositório:** `artemiosds/gestaosaude-sms`  
**Branch:** `main`  
**Commit analisado:** `a43c2b0d3fca990c332d5d42995107c8a32b324a`  
**Data:** 21/12/2026

## Resultado executivo

A auditoria confirmou que há um script Python legado que importa Playwright, mas ele não constitui uma suíte E2E. Também confirmou que a aplicação não declara `@playwright/test`, e que o cliente Supabase do navegador está gerado com a URL do projeto atual fixa no código.

Por isso, instalar Playwright e iniciar login/testes de escrita sem resolver a configuração do backend criaria risco de atingir dados reais. A decisão técnica é bloquear os E2E autenticados até que o ambiente separado seja comprovado.

## Evidências encontradas

| Área | Evidência | Conclusão |
|---|---|---|
| Dependências | `package.json` não declara `@playwright/test` | Não há runner formal instalado |
| Lockfile Bun | Referências opcionais a Playwright aparecem como peer de ferramentas Vitest | Não comprova instalação |
| Script legado | `auditoria_assinaturas.py` usa `playwright.async_api` | Script pontual, sem assertions, fixtures ou matriz de perfis |
| Cliente web | `src/integrations/supabase/client.ts` fixa URL/chave pública e é marcado como gerado | Variáveis Vitest não isolam o runtime E2E |
| Cliente administrativo | `client.server.ts` lê URL e chave de serviço do ambiente | Também precisa apontar ao projeto de teste |
| Middleware autenticado | `auth-middleware.ts` lê URL e chave pública do ambiente | Deve usar a mesma instância de teste |
| Supabase CLI | `supabase/config.toml` identifica o projeto atual | Não há segundo projeto de teste comprovado |
| Vitest | `vitest.config.ts` usa URL e chave fictícias | Configuração exclusiva dos testes unitários |
| CI | Workflow existente usa somente `workflow_dispatch` | Política de execução manual preservada |
| Login | `/auth` faz login por senha, consulta contexto e pode exigir MFA | E2E real deverá autenticar normalmente |

## Risco evitado

Não será usado o script legado para restaurar sessão via variável `LOVABLE_BROWSER_SUPABASE_SESSION_JSON`: isso injeta uma sessão serializada no localStorage e não oferece garantia de isolamento do backend. Tokens também não poderão ser incluídos em traces, capturas ou logs.

## Próximos passos técnicos

1. Rastrear no projeto Lovable/integração a fonte que gera os arquivos Supabase marcados como automáticos.
2. Confirmar a disponibilidade de um projeto Supabase separado para teste, com credenciais próprias e sem dados municipais reais.
3. Demonstrar que o frontend, middleware e cliente administrativo apontam todos para esse projeto.
4. Só então adicionar Playwright, guardas fail-fast, fixtures sintéticas e smoke tests.
5. Manter testes autenticados e de escrita bloqueados até a validação independente do isolamento.

## Alterações realizadas nesta entrega

- Atualizado `docs/fase-44-automacao-e2e.md` com as evidências e correções da auditoria.
- Criado este relatório.
- Nenhum arquivo funcional, dependência, lockfile, cliente gerado, configuração de produção, banco, migration, RPC, trigger, grant ou política RLS foi alterado.
- Nenhum teste E2E foi declarado aprovado.
