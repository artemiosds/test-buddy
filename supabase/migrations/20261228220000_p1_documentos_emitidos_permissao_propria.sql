-- P1 Frente B (28/12/2026): documentos emitidos com permissão própria.
-- Problema comprovado no banco: documentos_assinados tinha RLS ligada sem
-- nenhuma policy de SELECT (lista/KPI vazios para autenticados) e a tela
-- usava relatorio.exportar/documento.gerenciar (esta última nem existe em
-- permissoes) como chave de leitura. As permissões próprias já existem e
-- estão concedidas a 5 perfis: documento.visualizar e documento.download.
-- Aditiva e reversível. DOWN:
--   drop policy if exists "documentos_assinados_select_permissao_propria" on public.documentos_assinados;
--   (storage) recriar docs_assinados_read_own com 'documento.gerenciar'.
-- Nenhum dado é apagado ou alterado.

drop policy if exists "documentos_assinados_select_permissao_propria" on public.documentos_assinados;
create policy "documentos_assinados_select_permissao_propria"
  on public.documentos_assinados
  for select
  to authenticated
  using (
    public.is_master(auth.uid())
    or assinado_por_id = auth.uid()
    or public.has_permission(auth.uid(), 'documento.visualizar')
  );

-- Download do PDF original: dono, Master ou documento.download
-- (antes: documento.gerenciar, permissão inexistente).
drop policy if exists "docs_assinados_read_own" on storage.objects;
create policy "docs_assinados_read_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'documentos-assinados'
    and (
      (storage.foldername(name))[1] = (auth.uid())::text
      or public.is_master(auth.uid())
      or public.has_permission(auth.uid(), 'documento.download')
    )
  );
