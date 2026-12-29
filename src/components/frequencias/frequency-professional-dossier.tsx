import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2, CalendarDays, ClipboardList, FileText, IdCard, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge } from "@/components/shared";
import { supabase } from "@/integrations/supabase/client";
import { frequencyTabSearch } from "@/lib/frequency-workspace";

type Professional = {
  id: string;
  nome_completo: string;
  matricula: string | null;
  status: string;
  unidade_id: string | null;
  setor_id: string | null;
  cargos?: { nome: string } | null;
  funcoes?: { nome: string } | null;
  setores?: { nome: string } | null;
  unidades?: { nome: string } | null;
  vinculos?: { nome: string; natureza?: string | null } | null;
};

type HistoryItem = {
  key: string;
  competencia: string;
  ordem: number;
  tipo: "efetivos" | "contratados";
  status: string;
  unidade: string;
  setor: string | null;
  atualizado: string;
  dias: unknown;
  faltas: unknown;
  atestado: unknown;
  he50: unknown;
  he100: unknown;
  adicionalNoturno: unknown;
  plantoes: unknown;
  sobreaviso: unknown;
};

const displayValue = (value: unknown) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

function DetailTile({ label, value, detail }: { label: string; value: string | null | undefined; detail?: string | null }) {
  return (
    <div className="min-w-0 rounded-xl border border-border/70 bg-card px-3 py-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-foreground" title={value ?? undefined}>{value || "Não informado"}</p>
      {detail ? <p className="mt-0.5 truncate text-xs text-muted-foreground" title={detail}>{detail}</p> : null}
    </div>
  );
}

function labelCompetencia(mes?: number | null, ano?: number | null) {
  if (!mes || !ano) return "Competência não identificada";
  return String(mes).padStart(2, "0") + "/" + ano;
}

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("pt-BR");
}

/** Dossiê de consulta somente leitura, sob as permissões e o RLS existentes. */
export function FrequencyProfessionalDossier({
  professional,
  open,
  onOpenChange,
  competenciaId,
  currentStatuses = [],
  competenciaLabel = "Competência selecionada",
  currentStatusesLoading = false,
  currentStatusesError = false,
  currentStatusesFetching = false,
  onRetryCurrentStatuses,
}: {
  professional: Professional | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  competenciaId: string;
  currentStatuses?: string[];
  competenciaLabel?: string;
  currentStatusesLoading?: boolean;
  currentStatusesError?: boolean;
  currentStatusesFetching?: boolean;
  onRetryCurrentStatuses?: () => void;
}) {
  const history = useQuery({
    queryKey: ["frequency-professional-dossier", professional?.id],
    enabled: open && !!professional?.id,
    staleTime: 30_000,
    queryFn: async (): Promise<HistoryItem[]> => {
      if (!professional?.id) return [];

      const [efetivosResult, contratadosResult] = await Promise.all([
        supabase
          .from("frequencia_profissional")
          .select(`
            id, status_linha, dias_trabalhados, faltas_injustificadas, atestado,
            he_50, he_100, adicional_noturno, plantoes_extras, sobreaviso, updated_at,
            frequencias!inner(
              status, setor_id, deleted_at,
              competencia_unidades:competencia_unidade_id!inner(
                unidades:unidade_id(nome),
                competencias:competencia_id(ano, mes)
              ),
              setores:setor_id(nome)
            )
          `)
          .eq("profissional_id", professional.id)
          .is("deleted_at", null)
          .is("frequencias.deleted_at", null)
          .order("updated_at", { ascending: false })
          .limit(12),
        supabase
          .from("frequencias_contratados")
          .select(`
            id, status, dias_trabalhados, dias_falta, atestado, he_50, he_100,
            adn, plantoes, sobreaviso, updated_at,
            competencias:competencia_id(ano, mes),
            unidades:unidade_id(nome)
          `)
          .eq("profissional_id", professional.id)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
          .limit(12),
      ]);

      if (efetivosResult.error) throw efetivosResult.error;
      if (contratadosResult.error) throw contratadosResult.error;

      const efetivos = ((efetivosResult.data ?? []) as unknown as any[]).map((row): HistoryItem => {
        const folha = row.frequencias;
        const contexto = folha?.competencia_unidades;
        const competencia = contexto?.competencias;
        const mes = competencia?.mes ?? null;
        const ano = competencia?.ano ?? null;
        return {
          key: "efetivos:" + row.id,
          competencia: labelCompetencia(mes, ano),
          ordem: ano && mes ? ano * 100 + mes : 0,
          tipo: "efetivos",
          status: row.status_linha ?? folha?.status ?? "pendente",
          unidade: contexto?.unidades?.nome ?? "Unidade não identificada",
          setor: folha?.setores?.nome ?? null,
          atualizado: row.updated_at,
          dias: row.dias_trabalhados,
          faltas: row.faltas_injustificadas,
          atestado: row.atestado,
          he50: row.he_50,
          he100: row.he_100,
          adicionalNoturno: row.adicional_noturno,
          plantoes: row.plantoes_extras,
          sobreaviso: row.sobreaviso,
        };
      });

      const contratados = ((contratadosResult.data ?? []) as unknown as any[]).map((row): HistoryItem => {
        const competencia = row.competencias;
        const mes = competencia?.mes ?? null;
        const ano = competencia?.ano ?? null;
        return {
          key: "contratados:" + row.id,
          competencia: labelCompetencia(mes, ano),
          ordem: ano && mes ? ano * 100 + mes : 0,
          tipo: "contratados",
          status: row.status ?? "rascunho",
          unidade: row.unidades?.nome ?? "Unidade não identificada",
          setor: null,
          atualizado: row.updated_at,
          dias: row.dias_trabalhados,
          faltas: row.dias_falta,
          atestado: row.atestado,
          he50: row.he_50,
          he100: row.he_100,
          adicionalNoturno: row.adn,
          plantoes: row.plantoes,
          sobreaviso: row.sobreaviso,
        };
      });

      return [...efetivos, ...contratados]
        .sort((a, b) => b.ordem - a.ordem || b.atualizado.localeCompare(a.atualizado))
        .slice(0, 12);
    },
  });

  const natureza = (professional?.vinculos?.natureza ?? "") + " " + (professional?.vinculos?.nome ?? "");
  const vinculo = natureza.toLowerCase();
  const aba = /efetiv|estatut|comission/.test(vinculo) && !/terceir/.test(vinculo)
    ? "efetivos"
    : "contratados";
  const uniqueCurrentStatuses = [...new Set(currentStatuses)];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto border-l p-0 sm:max-w-4xl">
        {professional && (
          <div className="min-h-full">
            <div className="border-b border-border/70 bg-background px-4 py-5 sm:px-6">
              <SheetHeader className="space-y-3 text-left">
                <div className="flex items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <IdCard className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">
                      Gestão de Frequências · Dossiê funcional
                    </p>
                    <SheetTitle className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                      {professional.nome_completo}
                    </SheetTitle>
                    <SheetDescription className="mt-1">
                      Consulta consolidada do cadastro e da vida funcional. Os dados desta tela são somente leitura.
                    </SheetDescription>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge domain="profissional" value={professional.status} />
                  <Badge variant="outline" className="gap-1.5 border-primary/25 bg-primary/5 text-primary">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Somente leitura
                  </Badge>
                  <Badge variant="secondary">
                    Matrícula {professional.matricula ?? "não informada"}
                  </Badge>
                </div>
              </SheetHeader>
            </div>

            <div className="space-y-6 p-4 sm:p-6">
              <section aria-label="Dados cadastrais e vínculo" className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold tracking-tight text-foreground">Dados cadastrais e vínculo</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Informações atuais disponibilizadas na consulta de profissionais.</p>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Cadastro atual</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  <DetailTile label="Cargo" value={professional.cargos?.nome} />
                  <DetailTile label="Função" value={professional.funcoes?.nome} />
                  <DetailTile label="Vínculo" value={professional.vinculos?.nome} detail={professional.vinculos?.natureza} />
                  <DetailTile label="Unidade" value={professional.unidades?.nome} />
                  <DetailTile label="Setor" value={professional.setores?.nome ?? "Sem setor"} />
                  <DetailTile label="Matrícula" value={professional.matricula} />
                </div>
              </section>

              <section
                aria-label="Competência selecionada"
                className="space-y-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.06] via-card to-card p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="h-4 w-4 text-primary" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-foreground">Competência selecionada</h3>
                    </div>
                    <p className="mt-1 text-lg font-bold tabular-nums tracking-tight text-foreground">
                      {competenciaLabel}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <Building2 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                      {professional.unidades?.nome ?? "Unidade não informada"}
                      {professional.setores?.nome ? ` · ${professional.setores.nome}` : ""}
                    </p>
                  </div>
                  {currentStatusesFetching && !currentStatusesLoading && (
                    <span className="text-[11px] text-muted-foreground" aria-live="polite">Atualizando situação…</span>
                  )}
                </div>

                <div className="border-t border-border/60 pt-3" aria-live="polite">
                  {!competenciaId ? (
                    <p className="text-sm text-muted-foreground">Nenhuma competência foi selecionada para esta consulta.</p>
                  ) : currentStatusesLoading ? (
                    <div role="status" className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/20 border-t-primary" aria-hidden="true" />
                      Consultando lançamento da competência…
                    </div>
                  ) : currentStatusesError ? (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm text-destructive">
                      <span>Não foi possível consultar a situação do lançamento nesta competência.</span>
                      <Button type="button" size="sm" variant="outline" onClick={onRetryCurrentStatuses}>
                        <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                        Reconsultar
                      </Button>
                    </div>
                  ) : uniqueCurrentStatuses.length ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="mr-1 text-xs font-semibold text-muted-foreground">Situação encontrada:</span>
                      {uniqueCurrentStatuses.map((status, index) => (
                        <StatusBadge key={status + ":" + index} domain="frequencia" value={status} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Nenhum lançamento encontrado nesta competência para a unidade e o setor apresentados.
                    </p>
                  )}
                </div>
              </section>

              <section className="space-y-3" aria-label="Histórico de frequências">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold tracking-tight text-foreground">
                      <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" />
                      Histórico de frequências
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Até 12 registros mais recentes de Efetivos e Contratados, sem edição de lançamentos.
                    </p>
                  </div>
                  <Badge variant="outline">Últimos registros</Badge>
                </div>

                {history.isLoading ? (
                  <div role="status" className="rounded-xl border border-border/70 bg-card p-6 text-center text-sm text-muted-foreground">
                    Consultando histórico de frequências…
                  </div>
                ) : history.isError ? (
                  <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
                    <p>Não foi possível consultar o histórico deste profissional.</p>
                    <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => void history.refetch()}>
                      <RefreshCw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                      Tentar novamente
                    </Button>
                  </div>
                ) : !history.data?.length ? (
                  <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center">
                    <ClipboardList className="mx-auto h-6 w-6 text-muted-foreground/70" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-foreground">Nenhum registro de frequência</p>
                    <p className="mt-1 text-xs text-muted-foreground">Não há histórico disponível para este profissional.</p>
                  </div>
                ) : (
                  <div className="grid gap-3 xl:grid-cols-2">
                    {history.data.map(item => (
                      <article key={item.key} className="min-w-0 rounded-2xl border border-border/70 bg-card p-3 shadow-sm sm:p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-base font-bold tabular-nums tracking-tight text-foreground">{item.competencia}</p>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground" title={item.unidade}>
                              {item.unidade}{item.setor ? " · " + item.setor : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={item.tipo === "efetivos" ? "default" : "secondary"}>
                              {item.tipo === "efetivos" ? "Efetivos" : "Contratados"}
                            </Badge>
                            <StatusBadge domain={item.tipo === "efetivos" ? "linha" : "frequencia"} value={item.status} />
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {[
                            { label: "Dias", value: item.dias },
                            { label: "Faltas", value: item.faltas },
                            { label: "Atestados", value: item.atestado },
                            { label: "HE 50%", value: item.he50 },
                            { label: "HE 100%", value: item.he100 },
                            { label: "Adic. noturno", value: item.adicionalNoturno },
                            { label: "Plantões", value: item.plantoes },
                            { label: "Sobreaviso", value: item.sobreaviso },
                          ].map(metric => (
                            <div key={metric.label} className="rounded-lg bg-muted/45 px-2.5 py-2">
                              <p className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">{metric.label}</p>
                              <p className="mt-0.5 text-sm font-bold tabular-nums text-foreground">{displayValue(metric.value)}</p>
                            </div>
                          ))}
                        </div>
                        <p className="mt-3 flex items-center justify-end gap-1.5 border-t border-border/50 pt-2 text-[10px] text-muted-foreground">
                          Atualizado em {formatDate(item.atualizado)}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <footer className="flex flex-col gap-2 border-t border-border/70 pt-4 sm:flex-row">
                <Button asChild className="sm:flex-none" size="sm">
                  <Link to="/frequencias" search={frequencyTabSearch(aba, {
                    competenciaId: competenciaId || undefined,
                    unidadeId: professional.unidade_id ?? undefined,
                    setores: professional.setor_id ? [professional.setor_id] : [],
                  })}>
                    <ClipboardList className="mr-2 h-4 w-4" aria-hidden="true" />
                    Abrir folha desta unidade
                  </Link>
                </Button>
                <Button asChild variant="outline" className="sm:flex-none" size="sm">
                  <Link to="/profissionais/$id" params={{ id: professional.id }}>
                    <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                    Abrir cadastro completo
                  </Link>
                </Button>
              </footer>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
