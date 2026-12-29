# Fase 36 — Impressão Inteligente em A4

**Situação:** primeira entrega implementada; homologação técnica e visual pendente.
**Escopo:** PDFs Oficiais de Efetivos e Contratados, preservando o modelo institucional.

## Auditoria da base

- Os dois geradores já utilizavam A4 paisagem, cabeçalho institucional, paginação, faixa de assinatura e validação eletrônica.
- O modo compacto anterior reduzia espaçamento, mas não tentava uma composição densa específica para grupos pequenos quando havia assinaturas reservadas.
- Efetivos mede a altura de cada linha; Contratados usa jspdf-autotable com margens inferiores reservadas.
- O pipeline central de finalização continua responsável por assinatura, autenticação e download.

## Entrega 1

- Introduzida política de elegibilidade limitada a até 18 profissionais por grupo.
- Em Efetivos, o gerador mede a altura real de cada linha antes de escolher o layout. Só ativa a densidade de uma página quando todas as linhas cabem na área útil e a faixa de assinaturas permanece reservada.
- O modo denso reduz tipografia e altura somente na tentativa de uma página pequena; se nomes, situação funcional ou campos exigirem mais altura, o gerador volta à paginação compacta normal.
- Em Contratados, grupos compactos de até 18 usam tipografia e espaçamento menores tanto com assinatura quanto sem assinatura. A margem inferior continua sendo escolhida pelo estado real das assinaturas, e o jspdf-autotable mantém quebras de página quando o conteúdo não cabe.
- Nenhuma linha, coluna, valor, cabeçalho, assinatura ou selo de validação é removido.
- O texto da opção de impressão explica que páginas adicionais continuam sendo usadas quando necessárias.

## Invariantes preservadas

- Sem alteração de dados, cálculos de folha, filtros de impressão ou status de aprovação.
- Sem mudanças em assinaturas cadastradas, resolução hierárquica, pipeline de assinatura/validação ou permissões.
- PDFs permanecem A4 paisagem e com o mesmo conjunto de colunas e textos oficiais.
- Não foram modificadas exportações Excel, banco, migrations, RLS, RPCs ou triggers.

## Testes adicionados

- Política de elegibilidade (1–18; 19 fica fora do auto-fit).
- PDFs sintéticos de Efetivos com 8, 15 e 18 profissionais e assinatura reservada; 35 mantém páginas adicionais.
- PDFs sintéticos de Contratados com 18 profissionais com e sem assinatura, 18 linhas com nomes/cargos/lotação extensos e 60 linhas; todos os lançamentos e totais de paginação são conferidos.

## Homologação pendente

- Executar TypeScript, os testes focados de frequency-print-layout.test.ts e o build de produção.
- Gerar arquivos de revisão visual dos grupos de 8/15/18 e conteúdo longo e conferir leitura em escala 100%, assinaturas, selo e rodapés. Para gravar os PDFs em PowerShell: `$env:PDF_REVIEW_DIR = "$PWD\\artifacts\\frequency-pdf-review"; bunx vitest run src/lib/frequency-print-layout.test.ts`.
- Confirmar com a Secretaria que a tipografia densa de 5 pt em Efetivos e 5,8 pt em Contratados permanece legível no A4 físico.

A Fase 36 permanece em andamento até os testes automatizados e a conferência visual dos PDFs.
