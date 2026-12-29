import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileText, ImageIcon, Loader2, Paperclip, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/use-permissions";
import {
  registrarAnexoLinha,
  removerAnexoLinha,
  restaurarAnexoLinha,
  listarAnexosRemovidosLinha,
} from "@/lib/frequencias.functions";
import { listarAnexosLinha } from "@/lib/listar-anexos.functions";
import {
  ANEXO_ACCEPT,
  ANEXO_TAMANHO_MAX,
  formatarBytes,
  montarCaminhoAnexo,
  validarArquivoAnexo,
  type TipoAnexoEntidade,
} from "@/lib/anexos-linha";
import { enviarArquivoUniversal } from "@/lib/storage-universal";

/**
 * Anexos de comprovação vinculados a uma entidade da folha.
 *
 * - `tipoEntidade="frequencia"`: anexos da LINHA (atestado, laudo, portaria…);
 * - `tipoEntidade="frequencia_submissao"`: anexos da SUBMISSÃO da folha
 *   (escalas, plantões extras, memorandos) usados na análise da aprovação.
 *
 * O arquivo vai sempre para o bucket privado `documentos`; na tabela
 * `documentos` gravamos apenas metadados + caminho. A visualização usa URL
 * assinada de curta duração (5 min), gerada no servidor.
 */
export function AnexosEntidade({
  entidadeId,
  tipoEntidade = "frequencia",
  subtipo,
  unidadeId,
  setorId,
  canEdit = true,
  titulo = "Documentos anexados",
  mensagemSemEntidade = "Salve a folha antes de anexar documentos.",
  mostrarLixeira = true,
  onUploaded,
  onRemoved,
}: {
  entidadeId: string | null | undefined;
  tipoEntidade?: TipoAnexoEntidade;
  /** Recorte dentro da entidade (ex.: "efetivos" | "contratados"). */
  subtipo?: string;
  unidadeId: string | null | undefined;
  setorId?: string | null;
  canEdit?: boolean;
  titulo?: string;
  mensagemSemEntidade?: string;
  mostrarLixeira?: boolean;
  /** Chamado a cada anexo enviado (id do registro em `documentos`). */
  onUploaded?: (documentoId: string) => void;
  /** Chamado quando um anexo é removido da listagem ativa. */
  onRemoved?: (documentoId: string) => void;
}) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [verLixeira, setVerLixeira] = useState(false);

  const alvoId = entidadeId ?? null;
  const listar = useServerFn(listarAnexosLinha);
  const registrar = useServerFn(registrarAnexoLinha);
  const remover = useServerFn(removerAnexoLinha);
  const listarRemovidos = useServerFn(listarAnexosRemovidosLinha);
  const restaurar = useServerFn(restaurarAnexoLinha);
  const { has } = usePermissions();
  const podeVerLixeira = mostrarLixeira && has("documento.excluir");

  const chave = ["anexos-entidade", tipoEntidade, subtipo ?? null, alvoId, setorId ?? null] as const;
  const chaveLixeira = [
    "anexos-entidade-lixeira",
    tipoEntidade,
    subtipo ?? null,
    alvoId,
    setorId ?? null,
  ] as const;

  const { data: secretariaId } = useQuery({
    queryKey: ["unidade-secretaria", unidadeId],
    enabled: !!unidadeId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unidades")
        .select("secretaria_id")
        .eq("id", unidadeId!)
        .maybeSingle();
      if (error) throw error;
      return (data?.secretaria_id as string | null) ?? null;
    },
  });

  const {
    data: anexos,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: chave,
    enabled: !!alvoId,
    queryFn: async () =>
      (await listar({ data: { entidade_id: alvoId!, tipo_entidade: tipoEntidade, subtipo, setor_id: setorId ?? undefined } }))
        .anexos,
  });

  const { data: removidos, isFetching: carregandoLixeira } = useQuery({
    queryKey: chaveLixeira,
    enabled: !!alvoId && podeVerLixeira && verLixeira,
    queryFn: async () =>
      (
        await listarRemovidos({
          data: { entidade_id: alvoId!, tipo_entidade: tipoEntidade, subtipo, setor_id: setorId ?? undefined },
        })
      ).anexos,
  });

  const mRemover = useMutation({
    mutationFn: async (id: string) => {
      await remover({ data: { documento_id: id } });
      return id;
    },
    onSuccess: (id) => {
      toast.success("Anexo movido para a lixeira (arquivo preservado).");
      onRemoved?.(id);
      qc.invalidateQueries({ queryKey: chave });
      qc.invalidateQueries({ queryKey: chaveLixeira });
    },
    onError: (e: unknown) => toast.error((e as Error)?.message ?? "Falha ao remover o anexo."),
  });

  const mRestaurar = useMutation({
    mutationFn: async (id: string) => restaurar({ data: { documento_id: id } }),
    onSuccess: () => {
      toast.success("Anexo restaurado.");
      qc.invalidateQueries({ queryKey: chave });
      qc.invalidateQueries({ queryKey: chaveLixeira });
    },
    onError: (e: unknown) => toast.error((e as Error)?.message ?? "Falha ao restaurar o anexo."),
  });

  async function enviarArquivos(files: FileList | null) {
    if (!files?.length || !alvoId) return;
    if (!unidadeId || !secretariaId) {
      toast.error("Unidade sem secretaria vinculada — não é possível anexar.");
      return;
    }
    setEnviando(true);
    try {
      for (const file of Array.from(files)) {
        const check = validarArquivoAnexo(file);
        if (!check.ok) {
          toast.error(`${file.name}: ${check.erro}`);
          continue;
        }
        const path = montarCaminhoAnexo({
          secretariaId,
          unidadeId,
          entidadeId: alvoId,
          tipoEntidade,
          mime: check.mime,
        });
        const { storage_path } = await enviarArquivoUniversal({
          file,
          caminho: path,
          mime: check.mime,
          limiteBytes: ANEXO_TAMANHO_MAX,
        });
        const res = await registrar({
          data: {
            entidade_id: alvoId,
            tipo_entidade: tipoEntidade,
            subtipo,
            setor_id: setorId ?? undefined,
            unidade_id: unidadeId,
            secretaria_id: secretariaId,
            nome: file.name.slice(0, 255),
            storage_path,
            mime_type: check.mime,
            tamanho_bytes: file.size,
          },
        });
        if (res?.id) onUploaded?.(res.id);
      }
      toast.success("Anexo(s) enviado(s).");
      await refetch();
    } catch (e: unknown) {
      toast.error((e as Error)?.message ?? "Falha ao enviar o anexo.");
    } finally {
      setEnviando(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <section className="space-y-3" aria-label={titulo}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-foreground">{titulo}</h3>
          <p className="text-xs text-muted-foreground">
            {anexos ? anexos.length + " documento(s) anexado(s)" : "Documentos vinculados à folha"}
          </p>
        </div>
      </div>

      {!alvoId ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/25 p-3 text-xs leading-relaxed text-muted-foreground">
          {mensagemSemEntidade}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border border-border/70 bg-card" aria-busy={isFetching}>
            {isFetching && !anexos ? (
              <div role="status" className="flex items-center gap-2 p-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Carregando anexos…
              </div>
            ) : !anexos?.length ? (
              <div className="flex items-center gap-3 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-medium text-foreground">Nenhum documento anexado</p>
                  <p className="text-[11px] text-muted-foreground">Os arquivos enviados para esta folha aparecerão aqui.</p>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {anexos.map((a) => (
                  <li key={a.id} className="flex flex-col gap-2.5 p-3 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      {a.mime_type === "application/pdf" ? (
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-foreground" title={a.nome}>{a.nome}</div>
                      <div className="text-[11px] leading-relaxed text-muted-foreground">
                        {formatarBytes(a.tamanho_bytes)}
                        {a.created_at ? " · " + new Date(a.created_at).toLocaleDateString("pt-BR") : ""}
                        {a.enviado_por ? " · " + a.enviado_por : ""}
                      </div>
                    </div>
                    <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                      {a.url ? (
                        <Button asChild variant="outline" size="sm" className="h-9 flex-1 rounded-lg text-xs sm:flex-none">
                          <a href={a.url} target="_blank" rel="noreferrer" aria-label={"Abrir " + a.nome + " em nova aba"}>
                            Ver documento
                          </a>
                        </Button>
                      ) : (
                        <span
                          className="inline-flex min-h-8 flex-1 items-center rounded-lg border border-amber-500/25 bg-amber-500/[0.08] px-2.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 sm:flex-none"
                          title="O arquivo não está mais no armazenamento."
                        >
                          Arquivo indisponível
                        </span>
                      )}
                      {canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 shrink-0 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                          disabled={mRemover.isPending}
                          onClick={() => mRemover.mutate(a.id)}
                          aria-label={"Remover " + a.nome}
                          title={"Remover " + a.nome}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {canEdit && (
            <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border/70 bg-muted/15 p-3 sm:flex-row sm:items-center sm:justify-between">
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ANEXO_ACCEPT}
                className="hidden"
                aria-label="Selecionar documentos para anexar"
                onChange={(e) => enviarArquivos(e.target.files)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={enviando}
                className="h-10 w-full rounded-lg sm:w-auto"
                onClick={() => inputRef.current?.click()}
              >
                {enviando ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Paperclip className="mr-1 h-3.5 w-3.5" />
                )}
                {enviando ? "Enviando…" : "Anexar documento"}
              </Button>
              <span className="text-[11px] leading-relaxed text-muted-foreground">
                PDF, JPG, PNG ou WEBP · Até 10 MB por arquivo.
              </span>
            </div>
          )}

          {podeVerLixeira && (
            <div className="overflow-hidden rounded-xl border border-dashed border-border/70 bg-muted/15">
              <button
                type="button"
                aria-expanded={verLixeira}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => setVerLixeira((v) => !v)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {verLixeira ? "Ocultar lixeira" : "Ver removidos (lixeira)"}
              </button>
              {verLixeira && (
                <div className="border-t border-border/70 px-3 py-2.5">
                  {carregandoLixeira && !removidos ? (
                    <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Carregando lixeira…
                    </div>
                  ) : !removidos?.length ? (
                    <p className="py-1 text-xs text-muted-foreground">Nenhum anexo removido.</p>
                  ) : (
                    <ul className="divide-y divide-border/60">
                      {removidos.map((a) => (
                        <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            {a.mime_type === "application/pdf" ? (
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ImageIcon className="h-4 w-4" aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-muted-foreground line-through" title={a.nome}>
                              {a.nome}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatarBytes(a.tamanho_bytes)}
                              {a.purga_apos
                                ? " · guardado até " + new Date(a.purga_apos).toLocaleDateString("pt-BR")
                                : ""}
                            </div>
                          </div>
                          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
                            {a.url && (
                              <Button asChild variant="outline" size="sm" className="h-9 flex-1 rounded-lg text-xs sm:flex-none">
                                <a href={a.url} target="_blank" rel="noreferrer" aria-label={"Abrir " + a.nome + " em nova aba"}>
                                  Ver documento
                                </a>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-9 flex-1 rounded-lg text-xs sm:flex-none"
                              disabled={mRestaurar.isPending}
                              onClick={() => mRestaurar.mutate(a.id)}
                              aria-label={"Restaurar " + a.nome}
                            >
                              {mRestaurar.isPending ? (
                                <RotateCcw className="mr-1 h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Undo2 className="mr-1 h-3.5 w-3.5" />
                              )}
                              Restaurar
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default AnexosEntidade;
