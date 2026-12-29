import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, ShieldCheck, UserMinus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/hooks/use-permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  excluirLinhaAdministrativamenteContratados,
  excluirLinhaAdministrativamenteEfetivos,
  listarExclusoesAdministrativasContratados,
  listarExclusoesAdministrativasEfetivos,
  restaurarLinhaAdministrativamenteContratados,
  restaurarLinhaAdministrativamenteEfetivos,
} from "@/lib/frequencias-exclusoes.functions";

type LinhaAtual = {
  profissional: {
    id: string;
    nome?: string | null;
    matricula?: string | null;
    setor?: string | null;
  };
  linhaId?: string | null;
};

type ExclusaoAdministrativa = {
  id: string;
  profissional_id: string;
  nome: string;
  matricula: string | null;
  unidade: string;
  setor: string;
  motivo: string | null;
  excluido_em: string;
  status_folha: string;
  pode_restaurar: boolean;
};

export function ExclusoesCompetenciaDialog({
  competenciaId,
  unidadeId,
  linhas,
  folha = "efetivos",
}: {
  competenciaId: string;
  unidadeId: string;
  linhas: LinhaAtual[];
  folha?: "efetivos" | "contratados";
}) {
  const { data: me } = useCurrentUser();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const listarEfetivosFn = useServerFn(listarExclusoesAdministrativasEfetivos);
  const excluirEfetivosFn = useServerFn(excluirLinhaAdministrativamenteEfetivos);
  const restaurarEfetivosFn = useServerFn(restaurarLinhaAdministrativamenteEfetivos);
  const listarContratadosFn = useServerFn(listarExclusoesAdministrativasContratados);
  const excluirContratadosFn = useServerFn(excluirLinhaAdministrativamenteContratados);
  const restaurarContratadosFn = useServerFn(restaurarLinhaAdministrativamenteContratados);
  const ehContratados = folha === "contratados";
  const listarFn = ehContratados ? listarContratadosFn : listarEfetivosFn;
  const excluirFn = ehContratados ? excluirContratadosFn : excluirEfetivosFn;
  const restaurarFn = ehContratados ? restaurarContratadosFn : restaurarEfetivosFn;

  const exclusoesQuery = useQuery({
    queryKey: ["frequencia-exclusoes-administrativas", folha, competenciaId, unidadeId],
    enabled: !!me?.is_master && open && !!competenciaId && !!unidadeId,
    queryFn: () => listarFn({ data: { competencia_id: competenciaId, unidade_id: unidadeId } }),
    staleTime: 0,
  });

  const excluirMutation = useMutation({
    mutationFn: async () => {
      if (!selecionado) throw new Error("Selecione um profissional com lançamento salvo.");
      if (motivo.trim().length < 5) throw new Error("Informe um motivo com pelo menos 5 caracteres.");
      await excluirFn({ data: { competencia_id: competenciaId, linha_id: selecionado, motivo: motivo.trim() } });
    },
    onSuccess: async () => {
      toast.success("Profissional retirado somente desta competência.");
      setSelecionado(null);
      setMotivo("");
      await Promise.all([
        exclusoesQuery.refetch(),
        ...(ehContratados
          ? [
              queryClient.invalidateQueries({ queryKey: ["folha-contratados", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["folha-contratados-consolidado", competenciaId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId, "contratados"] }),
            ]
          : [
              queryClient.invalidateQueries({ queryKey: ["folha-efetivos", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencias-setores-status", "efetivos", competenciaId, unidadeId] }),
            ]),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível retirar o profissional."),
  });

  const restaurarMutation = useMutation({
    mutationFn: (linhaId: string) => restaurarFn({ data: { competencia_id: competenciaId, linha_id: linhaId } }),
    onSuccess: async () => {
      toast.success("Lançamento restaurado nesta competência.");
      await Promise.all([
        exclusoesQuery.refetch(),
        ...(ehContratados
          ? [
              queryClient.invalidateQueries({ queryKey: ["folha-contratados", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["folha-contratados-consolidado", competenciaId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId, "contratados"] }),
            ]
          : [
              queryClient.invalidateQueries({ queryKey: ["folha-efetivos", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencia-resumo", competenciaId, unidadeId] }),
              queryClient.invalidateQueries({ queryKey: ["frequencias-setores-status", "efetivos", competenciaId, unidadeId] }),
            ]),
      ]);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível restaurar o lançamento."),
  });

  const candidatos = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return linhas.filter((item) => {
      if (!item.linhaId) return false;
      const alvo = `${item.profissional.nome ?? ""} ${item.profissional.matricula ?? ""} ${item.profissional.setor ?? ""}`.toLocaleLowerCase("pt-BR");
      return !termo || alvo.includes(termo);
    }).slice(0, 100);
  }, [linhas, busca]);

  if (!me?.is_master) return null;

  const exclusoes = (exclusoesQuery.data?.exclusoes ?? []) as ExclusaoAdministrativa[];

  return (
    <Dialog open={open} onOpenChange={(value) => {
      setOpen(value);
      if (!value) { setSelecionado(null); setMotivo(""); setBusca(""); }
    }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-9 rounded-lg">
          <ShieldCheck className="mr-2 h-4 w-4" />
          Exclusões desta competência
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-4 sm:max-w-3xl sm:p-6">
        <DialogHeader className="space-y-2 pr-7">
          <DialogTitle className="text-base font-semibold tracking-tight sm:text-lg">Gestão administrativa de {ehContratados ? "Contratados" : "Efetivos"}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            Retire ou restaure um lançamento somente nesta competência. O cadastro do profissional e os demais meses não são alterados.
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
          <div className="flex items-center gap-2">
            <UserMinus className="h-4 w-4 text-muted-foreground" />
            <h3 className="font-semibold text-sm">Retirar profissional da competência</h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Somente lançamentos já salvos aparecem nesta lista. Folhas enviadas, em análise, aprovadas, arquivadas ou competências encerradas são bloqueadas pelo servidor.
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar por profissional, matrícula ou setor" aria-label="Buscar profissional por nome, matrícula ou setor" className="h-10 rounded-xl pl-10" />
          </div>
          <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-border/60 bg-muted/15 p-1.5">
            {candidatos.length ? candidatos.map((item) => (
              <button key={item.profissional.id} type="button" onClick={() => setSelecionado(item.linhaId ?? null)}
                aria-pressed={selecionado === item.linhaId}
                className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-transparent px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selecionado === item.linhaId ? "border-primary/20 bg-primary/10 ring-1 ring-primary/30" : ""}`}>
                <span className="min-w-0"><strong className="block truncate font-medium">{item.profissional.nome ?? "Profissional"}</strong>
                  <span className="block truncate text-xs text-muted-foreground">Matrícula {item.profissional.matricula ?? "—"} · {item.profissional.setor ?? "Sem setor"}</span></span>
                {selecionado === item.linhaId && <span className="text-xs font-semibold text-primary">Selecionado</span>}
              </button>
            )) : <p className="p-3 text-center text-xs text-muted-foreground">Nenhum lançamento salvo corresponde à busca.</p>}
          </div>
          <div className="space-y-1">
            <label htmlFor="motivo-exclusao-competencia" className="text-sm font-medium text-foreground">Motivo obrigatório</label>
            <Textarea id="motivo-exclusao-competencia" value={motivo} onChange={(event) => setMotivo(event.target.value)}
              placeholder="Registre por que este profissional não deve compor a folha desta competência." rows={3} maxLength={500} className="rounded-xl leading-relaxed" />
            <p className="text-right text-xs tabular-nums text-muted-foreground" aria-live="polite">{motivo.trim().length}/500 · mínimo de 5 caracteres</p>
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="destructive" className="h-10 rounded-lg" disabled={!selecionado || motivo.trim().length < 5 || excluirMutation.isPending}
              onClick={() => {
                if (window.confirm("Confirma retirar este profissional somente desta competência? O cadastro e os demais meses serão preservados.")) excluirMutation.mutate();
              }}>
              <UserMinus className="mr-2 h-4 w-4" />
              {excluirMutation.isPending ? "Registrando..." : "Retirar desta competência"}
            </Button>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm">Profissionais retirados anteriormente</h3>
            <Button size="sm" variant="ghost" className="h-9 rounded-lg" onClick={() => void exclusoesQuery.refetch()} disabled={exclusoesQuery.isFetching}>Atualizar lista</Button>
          </div>
          {exclusoesQuery.isError && <p role="alert" className="text-sm text-destructive">Não foi possível consultar as exclusões. Atualize a lista para tentar novamente.</p>}
          {exclusoesQuery.isLoading ? <p className="py-3 text-center text-sm text-muted-foreground">Consultando registros...</p>
            : exclusoes.length ? <div className="space-y-2">
              {exclusoes.map((item) => (
                <div key={item.id} className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background p-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <strong className="block text-sm">{item.nome}</strong>
                    <p className="text-xs text-muted-foreground">Matrícula {item.matricula ?? "—"} · {item.unidade} · {item.setor}</p>
                    <p className="text-sm">{item.motivo || "Motivo não registrado"}</p>
                    <p className="text-xs text-muted-foreground">Retirado em {item.excluido_em ? new Date(item.excluido_em).toLocaleString("pt-BR") : "—"}</p>
                    {!item.pode_restaurar && <p className="text-xs text-warning-soft-foreground">A restauração só é liberada quando a competência e a folha correspondente estão abertas para correção.</p>}
                  </div>
                  <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-lg" disabled={!item.pode_restaurar || restaurarMutation.isPending}
                    onClick={() => restaurarMutation.mutate(item.id)}>
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Restaurar
                  </Button>
                </div>
              ))}
            </div> : <p className="py-3 text-center text-sm text-muted-foreground">Não há exclusões administrativas registradas nesta competência e unidade.</p>}
        </section>
        <DialogFooter className="border-t border-border/60 pt-3 [&>button]:h-10 [&>button]:rounded-lg">
          <Button variant="outline" className="h-10 rounded-lg" onClick={() => setOpen(false)}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
