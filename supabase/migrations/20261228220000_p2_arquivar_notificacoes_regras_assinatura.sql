-- P2 (varredura 28/12/2026): arquivar em vez de excluir fisicamente.
-- Aditiva e reversível: nenhuma linha é apagada ou alterada; as colunas
-- nascem nulas (= registro visível, comportamento atual).
-- DOWN (manual, se necessário):
--   drop index if exists public.notificacoes_usuario_ativas_idx;
--   alter table public.notificacoes drop column if exists arquivada_em;
--   alter table public.assinatura_documento_regras drop column if exists deleted_at;

alter table public.notificacoes
  add column if not exists arquivada_em timestamptz;

comment on column public.notificacoes.arquivada_em is
  'Quando o usuário arquivou a notificação na própria caixa. Nulo = visível. Arquivar preserva a prova do aviso (sem DELETE físico).';

create index if not exists notificacoes_usuario_ativas_idx
  on public.notificacoes (usuario_id, created_at desc)
  where arquivada_em is null;

alter table public.assinatura_documento_regras
  add column if not exists deleted_at timestamptz;

comment on column public.assinatura_documento_regras.deleted_at is
  'Remoção lógica da regra (arquivada com ativa=false). Nulo = regra vigente no cadastro.';
