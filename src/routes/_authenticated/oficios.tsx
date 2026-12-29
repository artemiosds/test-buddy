import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Ban, Download, Mail, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { caixaAlta } from "@/lib/caixa-alta";
import { downloadCsv } from "@/lib/csv-export";
import {
  acompanharOficio,
  cancelarOficio,
  emitirOficio,
  excluirRascunhoOficio,
  listarOficios,
  listarOficiosParaCsv,
  numeroFormatado,
  prazoVencido,
  resumoOficios,
  rotuloEmissor,
  ROTULO_ACOMPANHAMENTO,
  ROTULO_SITUACAO,
  ROTULO_TIPO,
  salvarRascunhoOficio,
  validarOficio,
  type FiltrosOficios,
  type Oficio,
  type OficioAcompanhamento,
  type OficioTipo,
} from "@/lib/oficios";

export const Route = createFileRoute("/_authenticated/oficios")({
  component: OficiosPage,
});

const PAGE_SIZE = 50;
const ANO_ATUAL = new Date().getFullYear();
const HOJE = new Date().toISOString().slice(0, 10);

type Formulario = {
  id: string | null;
  tipo: OficioTipo;
  unidadeId: string;
  assunto: string;
  destinatario: string;
  observacao: string;
  prazoResposta: string;
};

const FORM_VAZIO: Formulario = {
  id: null,
  tipo: "secretaria",
  unidadeId: "",
  assunto: "",
  destinatario: "",
  observacao: "",
  prazoResposta: "",
};

function formatarData(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR");
}

function OficiosPage() {
  const { has, isLoading: permLoading } = usePermissions();
  const { data: me, isLoading: meLoading } = useCurrentUser();
  const { unidadesList, isGlobal } = useUnitScope();
  const isMaster = !!me?.is_master;

  // Permissões novas podem não estar ainda no JWT da sessão aberta;
  // a RPC get_my_permissions lê a matriz atual do banco.
  const { data: permsBanco = [] } = useQuery({
    queryKey: ["oficios-minhas-permissoes", me?.id],
    enabled: !!me?.id,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.rpc("get_my_permissions");
      if (error) throw error;
      return (data as unknown as string[]) ?? [];
    },
  });
  const pode = (codigo: string) => isMaster || has(codigo) || permsBanco.includes(codigo);
  const canView = pode("oficio.visualizar");
  const canEmitirSecretaria = pode("oficio.emitir_secretaria");
  const canEmitirUnidade = pode("oficio.emitir_unidade");
  const canEmitir = canEmitirSecretaria || canEmitirUnidade;
  const canCancelar = pode("oficio.cancelar");
  const canAcompanhar = pode("oficio.acompanhar");
  const canExportar = pode("oficio.exportar");

  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<FiltrosOficios["tipo"]>("all");
  const [situacao, setSituacao] = useState<FiltrosOficios["situacao"]>("all");
  const [acompanhamento, setAcompanhamento] =
    useState<FiltrosOficios["acompanhamento"]>("all");
  const [unidadeFiltro, setUnidadeFiltro] = useState<string>("all");
  const [ano, setAno] = useState<number>(ANO_ATUAL);
  const [page, setPage] = useState(0);

  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState<Formulario>(FORM_VAZIO);
  const [chaveEmissao, setChaveEmissao] = useState(() => crypto.randomUUID());
  const [cancelando, setCancelando] = useState<Oficio | null>(null);
  const [motivo, setMotivo] = useState("");

  const filtros: FiltrosOficios = {
    tipo,
    situacao,
    acompanhamento,
    unidadeId: unidadeFiltro,
    ano,
    busca,
  };

  const { data: resumo } = useQuery({
    queryKey: ["oficios-resumo", ano],
    enabled: canView,
    queryFn: () => resumoOficios(ano),
  });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["oficios", tipo, situacao, acompanhamento, unidadeFiltro, ano, busca, page],
    enabled: canView,
    queryFn: () => listarOficios(filtros, page, PAGE_SIZE),
  });
  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const totalPaginas = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const nomeUnidade = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const u of unidadesList) mapa.set(u.id, caixaAlta(u.sigla || u.nome));
    for (const u of resumo?.unidades ?? []) {
      mapa.set(u.unidade_id, caixaAlta(u.unidade_sigla || u.unidade_nome));
    }
    return mapa;
  }, [unidadesList, resumo]);

  function invalidar() {
    qc.invalidateQueries({ queryKey: ["oficios"] });
    qc.invalidateQueries({ queryKey: ["oficios-resumo"] });
  }

  function abrirNovo() {
    setForm({
      ...FORM_VAZIO,
      tipo: canEmitirSecretaria ? "secretaria" : "unidade",
      unidadeId: unidadesList[0]?.id ?? "",
    });
    setChaveEmissao(crypto.randomUUID());
    setFormAberto(true);
  }

  function abrirEdicao(o: Oficio) {
    setForm({
      id: o.id,
      tipo: o.tipo,
      unidadeId: o.unidade_id ?? "",
      assunto: o.assunto,
      destinatario: o.destinatario,
      observacao: o.observacao ?? "",
      prazoResposta: o.prazo_resposta ?? "",
    });
    setChaveEmissao(crypto.randomUUID());
    setFormAberto(true);
  }

  function dadosForm() {
    return {
      id: form.id,
      tipo: form.tipo,
      unidadeId: form.unidadeId || null,
      assunto: form.assunto,
      destinatario: form.destinatario,
      observacao: form.observacao,
      prazoResposta: form.prazoResposta || null,
    };
  }

  const salvarMut = useMutation({
    mutationFn: () => salvarRascunhoOficio(dadosForm()),
    onSuccess: () => {
      toast.success("Rascunho salvo. Nenhum número foi consumido.");
      setFormAberto(false);
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao salvar rascunho."),
  });

  const emitirMut = useMutation({
    mutationFn: () => emitirOficio(dadosForm(), chaveEmissao),
    onSuccess: (o) => {
      toast.success(
        `Ofício emitido: ${ROTULO_TIPO[o.tipo]} Nº ${numeroFormatado(o.numero, o.ano)}`,
      );
      setFormAberto(false);
      setChaveEmissao(crypto.randomUUID());
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao emitir ofício."),
  });

  const emitirRascunhoMut = useMutation({
    mutationFn: (o: Oficio) =>
      emitirOficio(
        {
          id: o.id,
          tipo: o.tipo,
          unidadeId: o.unidade_id,
          assunto: o.assunto,
          destinatario: o.destinatario,
          observacao: o.observacao ?? "",
          prazoResposta: o.prazo_resposta,
        },
        crypto.randomUUID(),
      ),
    onSuccess: (o) => {
      toast.success(
        `Ofício emitido: ${ROTULO_TIPO[o.tipo]} Nº ${numeroFormatado(o.numero, o.ano)}`,
      );
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao emitir ofício."),
  });

  const cancelarMut = useMutation({
    mutationFn: () => cancelarOficio(cancelando!.id, motivo),
    onSuccess: (o) => {
      toast.success(
        `Ofício ${numeroFormatado(o.numero, o.ano)} cancelado. O número não será reutilizado.`,
      );
      setCancelando(null);
      setMotivo("");
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao cancelar."),
  });

  const descartarMut = useMutation({
    mutationFn: (id: string) => excluirRascunhoOficio(id),
    onSuccess: () => {
      toast.success("Rascunho descartado.");
      invalidar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao descartar."),
  });

  const acompanharMut = useMutation({
    mutationFn: ({ o, valor }: { o: Oficio; valor: OficioAcompanhamento }) =>
      acompanharOficio(o.id, valor, o.prazo_resposta),
    onSuccess: () => invalidar(),
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar acompanhamento."),
  });

  async function exportarCsv() {
    try {
      const lista = await listarOficiosParaCsv(filtros);
      if (!lista.length) {
        toast.error("Nada para exportar com os filtros atuais.");
        return;
      }
      downloadCsv(`oficios-${ano}`, lista, [
        { header: "NÚMERO", value: (o) => numeroFormatado(o.numero, o.ano) },
        { header: "TIPO", value: (o) => ROTULO_TIPO[o.tipo] },
        {
          header: "UNIDADE",
          value: (o) => (o.unidade_id ? (nomeUnidade.get(o.unidade_id) ?? "") : ""),
        },
        { header: "ASSUNTO", value: (o) => caixaAlta(o.assunto) },
        { header: "DESTINATÁRIO", value: (o) => caixaAlta(o.destinatario) },
        { header: "SITUAÇÃO", value: (o) => ROTULO_SITUACAO[o.situacao] },
        {
          header: "ACOMPANHAMENTO",
          value: (o) => (o.acompanhamento ? ROTULO_ACOMPANHAMENTO[o.acompanhamento] : ""),
        },
        { header: "PRAZO DE RESPOSTA", value: (o) => o.prazo_resposta ?? "" },
        { header: "EMITIDO EM", value: (o) => formatarData(o.emitido_em) },
        { header: "MOTIVO DO CANCELAMENTO", value: (o) => o.motivo_cancelamento ?? "" },
        { header: "OBSERVAÇÃO", value: (o) => o.observacao ?? "" },
      ]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao exportar CSV.");
    }
  }

  function validarForm(): boolean {
    const erro = validarOficio(form.assunto, form.destinatario);
    if (erro) {
      toast.error(erro);
      return false;
    }
    if (form.tipo === "unidade" && !form.unidadeId) {
      toast.error("SELECIONE A UNIDADE EMISSORA.");
      return false;
    }
    if (form.tipo === "secretaria" && !form.unidadeId && !isGlobal) {
      toast.error("SELECIONE A UNIDADE DE ORIGEM.");
      return false;
    }
    return true;
  }

  const proximoPreview =
    form.tipo === "secretaria"
      ? resumo?.secretaria.proximo
      : resumo?.unidades.find((u) => u.unidade_id === form.unidadeId)?.proximo;

  if (permLoading || meLoading) {
    return <div className="p-8 text-center text-muted-foreground">Carregando...</div>;
  }
  if (!canView) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        Você não tem permissão para visualizar esta tela.
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold uppercase">
            <Mail className="h-6 w-6" /> Ofícios
          </h1>
          <p className="text-sm text-muted-foreground">
            Controle simples de numeração: ofício da secretaria usa a sequência geral de
            todas as unidades; ofício da unidade usa a sequência interna da unidade.
            Número só na emissão; cancelado nunca é reutilizado.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExportar && (
            <Button variant="outline" size="sm" onClick={exportarCsv}>
              <Download className="mr-1 h-4 w-4" /> CSV
            </Button>
          )}
          {canEmitir && (
            <Button size="sm" onClick={abrirNovo}>
              <Plus className="mr-1 h-4 w-4" /> NOVO OFÍCIO
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border p-3">
          <div className="text-xs font-medium uppercase text-muted-foreground">
            Secretaria — próximo número ({ano})
          </div>
          <div className="text-2xl font-semibold">
            {resumo ? numeroFormatado(resumo.secretaria.proximo, ano) : "—"}
          </div>
          <div className="text-xs text-muted-foreground">
            Último usado:{" "}
            {resumo && resumo.secretaria.ultimo > 0
              ? numeroFormatado(resumo.secretaria.ultimo, ano)
              : "nenhum"} · {resumo?.secretaria.emitidos ?? 0} emitidos ·{" "}
            {resumo?.secretaria.cancelados ?? 0} cancelados
          </div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs font-medium uppercase text-muted-foreground">
            Aguardando resposta
          </div>
          <div className="text-2xl font-semibold">{resumo?.aguardando_resposta ?? "—"}</div>
          <div className="text-xs text-muted-foreground">No seu escopo</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs font-medium uppercase text-muted-foreground">
            Prazo vencido
          </div>
          <div className="text-2xl font-semibold">{resumo?.prazo_vencido ?? "—"}</div>
          <div className="text-xs text-muted-foreground">Aguardando e fora do prazo</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs font-medium uppercase text-muted-foreground">
            Unidades no escopo
          </div>
          <div className="text-2xl font-semibold">{resumo?.unidades.length ?? "—"}</div>
          <div className="text-xs text-muted-foreground">
            Cada uma com sua sequência interna
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <Label className="uppercase">Buscar</Label>
          <Input
            placeholder="Assunto, destinatário ou número"
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <div>
          <Label className="uppercase">Tipo</Label>
          <Select
            value={tipo}
            onValueChange={(v) => {
              setTipo(v as FiltrosOficios["tipo"]);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TODOS</SelectItem>
              <SelectItem value="secretaria">DA SECRETARIA</SelectItem>
              <SelectItem value="unidade">DA UNIDADE</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="uppercase">Situação</Label>
          <Select
            value={situacao}
            onValueChange={(v) => {
              setSituacao(v as FiltrosOficios["situacao"]);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TODAS</SelectItem>
              <SelectItem value="rascunho">RASCUNHO</SelectItem>
              <SelectItem value="emitido">EMITIDO</SelectItem>
              <SelectItem value="cancelado">CANCELADO</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="uppercase">Acompanhamento</Label>
          <Select
            value={acompanhamento}
            onValueChange={(v) => {
              setAcompanhamento(v as FiltrosOficios["acompanhamento"]);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TODOS</SelectItem>
              <SelectItem value="aguardando_resposta">AGUARDANDO RESPOSTA</SelectItem>
              <SelectItem value="respondido">RESPONDIDO</SelectItem>
              <SelectItem value="arquivado">ARQUIVADO</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="uppercase">Unidade</Label>
          <Select
            value={unidadeFiltro}
            onValueChange={(v) => {
              setUnidadeFiltro(v);
              setPage(0);
            }}
          >
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">TODAS DO ESCOPO</SelectItem>
              {(resumo?.unidades ?? []).map((u) => (
                <SelectItem key={u.unidade_id} value={u.unidade_id}>
                  {caixaAlta(u.unidade_sigla || u.unidade_nome)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="uppercase">Ano</Label>
          <Select
            value={String(ano)}
            onValueChange={(v) => {
              setAno(Number(v));
              setPage(0);
            }}
          >
            <SelectTrigger className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[ANO_ATUAL + 1, ANO_ATUAL, ANO_ATUAL - 1, ANO_ATUAL - 2].map((a) => (
                <SelectItem key={a} value={String(a)}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isError ? (
        <div className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
          Falha ao carregar ofícios: {error instanceof Error ? error.message : "erro desconhecido"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs uppercase">
                <th className="p-2">Número</th>
                <th className="p-2">Tipo / Emissor</th>
                <th className="p-2">Assunto</th>
                <th className="p-2">Destinatário</th>
                <th className="p-2">Situação</th>
                <th className="p-2">Acompanhamento</th>
                <th className="p-2">Emitido em</th>
                <th className="p-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    Nenhum ofício com os filtros atuais.
                    {canEmitir ? " Clique em NOVO OFÍCIO para emitir o primeiro." : ""}
                  </td>
                </tr>
              ) : (
                rows.map((o) => {
                  const vencido = prazoVencido(o, HOJE);
                  return (
                    <tr key={o.id} className="border-b last:border-0">
                      <td className="whitespace-nowrap p-2 font-semibold">
                        {numeroFormatado(o.numero, o.ano)}
                      </td>
                      <td className="p-2">
                        <div className="text-xs font-medium uppercase">
                          {rotuloEmissor({
                            tipo: o.tipo,
                            unidade_nome: o.unidade_id
                              ? (nomeUnidade.get(o.unidade_id) ?? null)
                              : null,
                          })}
                        </div>
                        {o.tipo === "secretaria" && o.unidade_id && (
                          <div className="text-xs text-muted-foreground">
                            Origem: {nomeUnidade.get(o.unidade_id) ?? "—"}
                          </div>
                        )}
                      </td>
                      <td className="max-w-72 p-2">
                        <div className="font-medium uppercase">{caixaAlta(o.assunto)}</div>
                        {o.observacao && (
                          <div className="truncate text-xs text-muted-foreground">
                            {o.observacao}
                          </div>
                        )}
                      </td>
                      <td className="max-w-56 p-2 uppercase">{caixaAlta(o.destinatario)}</td>
                      <td className="p-2">
                        <Badge
                          variant={
                            o.situacao === "emitido"
                              ? "default"
                              : o.situacao === "cancelado"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {ROTULO_SITUACAO[o.situacao]}
                        </Badge>
                        {o.situacao === "cancelado" && o.motivo_cancelamento && (
                          <div className="mt-1 max-w-48 text-xs text-muted-foreground">
                            {o.motivo_cancelamento}
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        {o.situacao === "emitido" && o.acompanhamento ? (
                          canAcompanhar ? (
                            <Select
                              value={o.acompanhamento}
                              onValueChange={(v) =>
                                acompanharMut.mutate({
                                  o,
                                  valor: v as OficioAcompanhamento,
                                })
                              }
                            >
                              <SelectTrigger className="h-8 w-48 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="aguardando_resposta">
                                  AGUARDANDO RESPOSTA
                                </SelectItem>
                                <SelectItem value="respondido">RESPONDIDO</SelectItem>
                                <SelectItem value="arquivado">ARQUIVADO</SelectItem>
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-xs uppercase">
                              {ROTULO_ACOMPANHAMENTO[o.acompanhamento]}
                            </span>
                          )
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {o.prazo_resposta && o.situacao === "emitido" && (
                          <div
                            className={`mt-1 text-xs ${vencido ? "font-semibold text-destructive" : "text-muted-foreground"}`}
                          >
                            Prazo: {formatarData(o.prazo_resposta)}
                            {vencido ? " (VENCIDO)" : ""}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap p-2">{formatarData(o.emitido_em)}</td>
                      <td className="whitespace-nowrap p-2 text-right">
                        {o.situacao === "rascunho" && canEmitir && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Editar rascunho"
                              onClick={() => abrirEdicao(o)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Emitir e numerar"
                              disabled={emitirRascunhoMut.isPending}
                              onClick={() => emitirRascunhoMut.mutate(o)}
                            >
                              <Send className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Descartar rascunho"
                              disabled={descartarMut.isPending}
                              onClick={() => descartarMut.mutate(o.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        {o.situacao === "emitido" && canCancelar && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Cancelar ofício"
                            onClick={() => {
                              setCancelando(o);
                              setMotivo("");
                            }}
                          >
                            <Ban className="h-4 w-4" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {total} ofício(s) · página {page + 1} de {totalPaginas}
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            ANTERIOR
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= totalPaginas}
            onClick={() => setPage((p) => p + 1)}
          >
            PRÓXIMA
          </Button>
        </div>
      </div>

      <Dialog open={formAberto} onOpenChange={setFormAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="uppercase">
              {form.id ? "Editar rascunho" : "Novo ofício"}
            </DialogTitle>
            <DialogDescription>
              Preencha assunto e destinatário e emita: o número sai na hora, da
              sequência escolhida. Salvar rascunho não consome número.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={form.tipo === "secretaria" ? "default" : "outline"}
                disabled={!canEmitirSecretaria}
                onClick={() => setForm((f) => ({ ...f, tipo: "secretaria" }))}
              >
                DA SECRETARIA
              </Button>
              <Button
                type="button"
                variant={form.tipo === "unidade" ? "default" : "outline"}
                disabled={!canEmitirUnidade}
                onClick={() => setForm((f) => ({ ...f, tipo: "unidade" }))}
              >
                DA UNIDADE
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {form.tipo === "secretaria"
                ? "Sequência geral da secretaria, igual para todas as unidades."
                : "Sequência interna da unidade, separada da secretaria."}
              {proximoPreview != null && (
                <>
                  {" "}
                  Próximo número:{" "}
                  <strong>{numeroFormatado(proximoPreview, ANO_ATUAL)}</strong>
                </>
              )}
            </p>
            <div>
              <Label className="uppercase">
                {form.tipo === "secretaria" ? "Unidade de origem" : "Unidade emissora"}
              </Label>
              <Select
                value={form.unidadeId || "none"}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, unidadeId: v === "none" ? "" : v }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a unidade" />
                </SelectTrigger>
                <SelectContent>
                  {form.tipo === "secretaria" && isGlobal && (
                    <SelectItem value="none">SECRETARIA (SEM UNIDADE)</SelectItem>
                  )}
                  {unidadesList.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {caixaAlta(u.sigla || u.nome)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="uppercase">Assunto *</Label>
              <Input
                autoFocus
                placeholder="Ex.: SOLICITAÇÃO DE MATERIAL DE EXPEDIENTE"
                value={form.assunto}
                onChange={(e) => setForm((f) => ({ ...f, assunto: e.target.value }))}
              />
            </div>
            <div>
              <Label className="uppercase">Destinatário *</Label>
              <Input
                placeholder="Ex.: PREFEITURA MUNICIPAL DE ORIXIMINÁ"
                value={form.destinatario}
                onChange={(e) => setForm((f) => ({ ...f, destinatario: e.target.value }))}
              />
            </div>
            <div>
              <Label className="uppercase">Prazo de resposta (opcional)</Label>
              <Input
                type="date"
                value={form.prazoResposta}
                onChange={(e) => setForm((f) => ({ ...f, prazoResposta: e.target.value }))}
              />
            </div>
            <div>
              <Label className="uppercase">Observação (opcional)</Label>
              <Textarea
                rows={2}
                value={form.observacao}
                onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={salvarMut.isPending || emitirMut.isPending}
              onClick={() => validarForm() && salvarMut.mutate()}
            >
              SALVAR RASCUNHO
            </Button>
            <Button
              disabled={salvarMut.isPending || emitirMut.isPending}
              onClick={() => validarForm() && emitirMut.mutate()}
            >
              <Send className="mr-1 h-4 w-4" /> EMITIR E NUMERAR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancelando} onOpenChange={(aberto) => !aberto && setCancelando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase">
              Cancelar ofício{" "}
              {cancelando ? numeroFormatado(cancelando.numero, cancelando.ano) : ""}
            </DialogTitle>
            <DialogDescription>
              O número fica registrado como cancelado e nunca será reutilizado.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label className="uppercase">Motivo do cancelamento *</Label>
            <Textarea
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: emitido com destinatário errado"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelando(null)}>
              VOLTAR
            </Button>
            <Button
              variant="destructive"
              disabled={motivo.trim().length < 3 || cancelarMut.isPending}
              onClick={() => cancelarMut.mutate()}
            >
              CANCELAR OFÍCIO
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
