# Controle de Ofícios simples — 29/12/2026

Decisão do Artemio: nada de assinatura, nada complexo. Só numerar,
registrar e acompanhar, em menos de 30 segundos por emissão.

## Os dois tipos

- **Ofício da Secretaria** — sequência geral única da secretaria inteira,
  sincronizada com todas as unidades cadastradas. Qualquer
  unidade/perfil autorizado emite a partir da sua unidade de origem e
  recebe o próximo número dessa sequência (ex.: 001/2027).
- **Ofício da Unidade** — cada unidade tem a sua sequência interna,
  separada da secretaria e das outras unidades.

## Regras implantadas

- Número só na emissão; rascunho não consome sequência.
- Sequência anual automática por tipo (secretaria) e por unidade;
  virada de ano volta a 001 sem nenhuma ação manual.
- Cancelado nunca é reutilizado (número fica registrado com o motivo).
- Assunto e destinatário obrigatórios, gravados em caixa alta.
- Todos os perfis autorizados veem os números usados da secretaria;
  os da unidade, quem tem escopo nela. Rascunho só o autor vê.
- Busca (assunto/destinatário/número) e filtros por tipo, situação,
  acompanhamento, unidade e ano; CSV do filtro; menu **Operação**.
- Acompanhamento simples: aguardando resposta / respondido / arquivado,
  com prazo de resposta opcional e destaque de prazo vencido.
- Rótulos exibidos em caixa alta padronizada.

## Permissões `oficio.*`

| Perfil | Permissões |
|---|---|
| MASTER | todas (7) |
| GESTOR | todas (7), no escopo dele (amplo salvo restrição do MASTER) |
| DIRETOR_UNIDADE | visualizar, emitir secretaria/unidade, cancelar, acompanhar, exportar — na unidade do escopo |
| ADMINISTRATIVO | idem DIRETOR_UNIDADE |
| CONSULTA | só visualizar números/metadados |

RLS forçada nas três tabelas novas (`oficios`, `oficio_sequencias`,
`oficio_movimentacoes`); leitura por policy, escrita somente pelas RPCs
transacionais (`oficio_emitir`, `oficio_salvar_rascunho`,
`oficio_cancelar`, `oficio_excluir_rascunho`, `oficio_acompanhar`,
`oficio_resumo`), com trava por sequência (emissões simultâneas não
colidem), idempotência na emissão e auditoria em
`oficio_movimentacoes` + `audit_log`.

Migration aditiva e reversível:
`supabase/migrations/20261229073000_controle_oficios_simples.sql`
(DOWN comentado no fim do arquivo). Nenhum dado existente alterado.

## Verificação (29/12/2026)

- Teste completo em transação com **rollback** (antes e depois de
  aplicar a migration), com sessões reais por perfil:
  secretaria 1 → 2 → cancela 2 → próximo é 3 (não reutiliza);
  rascunho sem número e próximo continua 4; emissão repetida com a
  mesma chave devolve o mesmo número; virada de ano começa em
  001/2027; unidade do ADMINISTRATIVO com sequência própria 1, 2;
  ADMINISTRATIVO emitindo da sua unidade entra na sequência geral (5);
  fora do escopo bloqueado; CONSULTA vê a secretaria e não emite;
  DIRETOR emite na sua unidade; INSERT direto na tabela bloqueado;
  11 movimentações e 11 registros de auditoria gerados no teste.
  Após o rollback: 0 ofícios, 0 sequências — nada de teste ficou.
- Contagens antes/depois idênticas: 972 profissionais, 360 folhas,
  2.408 linhas de efetivos, 1.679 de contratados, 106 pendências
  (11 abertas), 383 do Piso, 20 unidades, 17 usuários.
- Sintaxe dos arquivos novos/alterados conferida com `bun build`
  (externos) e lógica pura testada; build completo não rodado neste
  ambiente (sem clone) — declarar, como nas fases anteriores.
- Publicação no Lovable é do Artemio; conferir logado depois, inclusive
  o item **Ofícios** no menu Operação (sessões já abertas podem precisar
  sair/entrar para o menu enxergar a permissão nova; a tela em si lê a
  matriz atual do banco).

## Pendências / próximos passos possíveis

- Conferência visual logada por perfil após publicar (emissão real de
  um ofício de cada tipo e cancelamento).
- Se houver numeração de 2026 fora do sistema, importar/ajustar a
  sequência inicial antes do uso oficial em 2027 (hoje começa do zero;
  a primeira emissão de 2027 será 001/2027).
- Regenerar os tipos do Supabase para retirar o recorte tipado de
  `src/lib/oficios.ts`.
