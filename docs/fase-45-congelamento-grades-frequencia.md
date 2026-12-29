# Fase 45 — Restauração do congelamento e rolagem das grades de frequência

**Repositório:** `artemiosds/gestaosaude-sms`  
**Branch:** `main`  
**Commit-base:** `101b093cb54d556896a889d6b5126cc50307708e`  
**Escopo:** interface das grades de Efetivos e Contratados.

## Diagnóstico comparativo

A comparação dos componentes de frequência do repositório principal com a referência `artemiosds/test-buddy` identificou diferença no conjunto de colunas congeladas:

- Efetivos: a versão atual mantinha fixas apenas Matrícula e Profissional; a referência também mantinha Situação e Proj.
- Contratados: a versão atual mantinha fixas Matrícula e Nome; a referência mantinha Nº, Matrícula, Nome e CPF.

A base CSS compartilhada já continha o comportamento `position: sticky`, níveis de sobreposição, sombra da última coluna fixa e rolagem interna. A diferença principal estava nos contratos de colunas e nas classes/posições aplicadas no cabeçalho, corpo e totais. Por isso, a correção ficou nos componentes e no helper de configuração, sem reescrever o CSS global.

## Implementação

- Centralizada a definição das colunas congeladas em `frequency-grid-columns.ts`.
- Efetivos, modo normal: Matrícula, Profissional, Situação e Proj.
- Efetivos, modo compacto: Matrícula, Profissional e Situação; Proj segue recolhida.
- Contratados, modo normal: Nº, Matrícula, Nome e CPF.
- Contratados, modo compacto: Nº, Matrícula e Nome; CPF segue recolhido.
- Cabeçalhos, linhas e totais usam os mesmos deslocamentos horizontais.
- A regra mobile foi preservada e corrigida no breakpoint de até 639px: metadados são descongelados, enquanto a coluna principal do nome permanece fixa.
- A exceção CSS considera explicitamente `erp-sticky-primary`, inclusive quando a coluna Nome também recebe `erp-sticky-last` no modo compacto de Contratados; assim, a regra genérica de descongelamento não a remove.

## Preservação

A alteração não modifica consultas Supabase, funções de servidor, payloads, persistência, cálculos, campos de lançamento, navegação por teclado, colagem, autosave, contingência, aprovação, devolução, retificação, permissões, escopo de unidade, políticas de acesso, exportações, PDFs, banco, migrations, RLS, triggers, RPCs, grants, dependências ou workflows.

## Testes e homologação

Foram acrescentados testes unitários de contrato para a ordem, largura e conjunto de colunas congeladas nos modos normal e compacto das duas grades. Também foi incluído teste de regressão que lê `src/styles.css` e verifica que os seletores mobile descongelam metadados sem remover `.erp-sticky-primary`.

A revisão estática posterior confirmou que os seis seletores mobile de descongelamento excluem explicitamente `.erp-sticky-primary`. A busca de código na `main` encontrou essa classe apenas nas duas páginas de Frequências. Essa conferência de código não substitui a validação visual em navegador.

**Verificações parciais neste ambiente (sem substituir a homologação):**
- Compilação isolada de `frequency-grid-columns.ts` com TypeScript global em modo estrito: sem erros.
- Oito verificações de execução Node sobre offsets cumulativos, ordem/largura das colunas e modos normal/compacto: aprovadas.
- Revisão estática das duas páginas: offsets declarados em escopo de módulo, todas as referências `L.*` correspondentes às chaves configuradas e classe principal sticky presente na coluna Nome.
- Conferência estática do breakpoint mobile: os seletores de descongelamento excluem explicitamente `.erp-sticky-primary`.

**Limitação:** Vitest, TypeScript estrito do projeto inteiro e build de produção não foram executados. A inclusão dos testes e as verificações isoladas não equivalem à homologação completa. A validação integral permanece pendente até a execução no ambiente com as dependências e configuração do projeto.

## Resultado

A Fase 45 restaura o padrão visual de congelamento da referência, com ajuste explícito para o modo compacto e preservação da regra responsiva mobile. Este registro não declara aprovação de testes que ainda não foram executados.
