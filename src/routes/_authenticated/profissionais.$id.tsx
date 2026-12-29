import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useConfirm } from "@/components/shared/ConfirmDialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2, FileBarChart, RefreshCw } from "lucide-react";
import { usePermissions } from "@/hooks/use-permissions";
import { PageHeader, DataTable, EmptyState, type DataTableColumn } from "@/components/shared";
import type { Database } from "@/integrations/supabase/types";
import {
  DocumentosTab as DossieDocumentosTab,
  DossieToolbar,
  DossieSectionHeader,
  LotacoesTable,
  MovimentacoesTable,
  ObservacoesTab as DossieObservacoesTab,
  ProfissionalHeader,
  ResumoExecutivoGrid,
  TimelineFuncional,
  type DossieDocumento,
  type LookupMap,
  type ProfHeaderData,
} from "@/components/profissionais/dossie";
import {
  EVENTO_LABELS,
  computeDossieResumo,
  deriveMovimentacoes,
  type HistoricoEvento,
} from "@/lib/dossie";
import { downloadCsv } from "@/lib/csv-export";
import { montarLinhaTempoProfissional } from "@/lib/linha-tempo-profissional";
import { LinhaTempoProfissional } from "@/components/profissionais/LinhaTempoProfissional";

export const Route = createFileRoute("/_authenticated/profissionais/$id")({ 
  component: ProfissionalDetailPage,
});

type TipoEvento = Database["public"]["Enums"]["tipo_evento_funcional"];
type StatusPend = Database["public"]["Enums"]["status_pendencia"];

const EVENTO_LABEL: Record<TipoEvento, string> = {
  admissao: "Admissão",
  transferencia: "Transferência",
  promocao: "Promoção",
  mudanca_cargo: "Mudança de cargo",
  mudanca_funcao: "Mudança de função",
  mudanca_vinculo: "Mudança de vínculo",
  afastamento: "Afastamento",
  retorno: "Retorno",
  ferias: "Férias",
  licenca: "Licença",
  desligamento: "Desligamento",
  outro: "Outro",
};

const MES_LABEL = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

type FormState = {
  tipo_evento: TipoEvento;
  data_inicio: string;
  data_fim: string;
  motivo: string;
  documento_referencia: string;
  observacoes: string;
};

const EMPTY: FormState = {
  tipo_evento: "outro",
  data_inicio: new Date().toISOString().slice(0, 10),
  data_fim: "",
  motivo: "",
  documento_referencia: "",
  observacoes: "",
};

import {
  formatDate as fmtDate,
  formatNumber as fmtNum,
  formatCPF as fmtCPF,
} from "@/lib/formatters";

function ProfissionalDetailPage() {
  const { id } = Route.useParams();
  const [tab, setTab] = useState<string>("resumo");
  const [filtroDossie, setFiltroDossie] = useState("");

  const {
    data: profissional,
    isLoading: loadingProf,
    isError: profissionalError,
    refetch: retryProfissional,
  } = useQuery({
    queryKey: ["profissional-detail", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select(
          `id, nome_completo, nome_social, cpf, matricula, email, telefone,
           data_nascimento, sexo, data_admissao, carga_horaria_semanal, status,
           observacoes, banco, agencia, conta_corrente, proj, h_p, c_h, jorn,
           conselho_classe, conselho_numero, conselho_uf, conselho_validade,
           situacao_funcional,
           secretaria:secretarias(nome, sigla),
           unidade:unidades(id, nome, sigla),
           setor:setores!profissionais_setor_id_fkey(id, nome),
           cargo:cargos(nome),
           funcao:funcoes(nome),
           vinculo:vinculos(nome, natureza),
           gestor:profissionais!profissionais_gestor_imediato_id_fkey(id, nome_completo, matricula)`,
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: historico = [] } = useQuery({
    queryKey: ["historico", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissional_historico_funcional")
        .select("*")
        .eq("profissional_id", id)
        .is("deleted_at", null)
        .order("data_inicio", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as HistoricoEvento[];
    },
  });

  const { data: linhasResumo = [] } = useLinhasFrequencia(id);
  const { data: pendCounts } = useQuery({
    queryKey: ["prof-pend-counts", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_pendencias")
        .select("status, frequencia_profissional!inner(profissional_id)")
        .is("deleted_at", null)
        .eq("frequencia_profissional.profissional_id", id);
      if (error) throw error;
      const rows = (data ?? []) as unknown as Array<{ status: string }>;
      const abertas = rows.filter(
        (r) => r.status !== "resolvida" && r.status !== "cancelada",
      ).length;
      const resolvidas = rows.filter((r) => r.status === "resolvida").length;
      return { abertas, resolvidas };
    },
  });

  const resumo = useMemo(
    () =>
      computeDossieResumo({
        historico,
        linhas: (linhasResumo ?? []).map((r) => {
          const c = r.frequencias?.competencia_unidades?.competencias;
          return {
            status_linha: r.status_linha,
            faltas_injustificadas: r.faltas_injustificadas,
            faltas_justificadas: r.faltas_justificadas,
            he_50: r.he_50,
            he_100: r.he_100,
            competencia_key: c ? `${c.ano}-${c.mes}` : null,
            unidade_id: r.frequencias?.competencia_unidades?.unidade_id ?? null,
          };
        }),
        pendenciasAbertas: pendCounts?.abertas ?? 0,
        pendenciasResolvidas: pendCounts?.resolvidas ?? 0,
      }),
    [historico, linhasResumo, pendCounts],
  );

  const headerData: ProfHeaderData | null = profissional
    ? {
        nome_completo: profissional.nome_completo,
        nome_social: profissional.nome_social,
        matricula: profissional.matricula,
        cpf: profissional.cpf,
        status: profissional.status,
        situacao_funcional: profissional.situacao_funcional,
        data_admissao: profissional.data_admissao,
        cargo: profissional.cargo,
        funcao: profissional.funcao,
        unidade: profissional.unidade,
        setor: profissional.setor,
        vinculo: profissional.vinculo,
      }
    : null;

  const handleExport = () => {
    const movs = deriveMovimentacoes(historico);
    downloadCsv(`dossie-${profissional?.matricula ?? id}`, movs, [
      { header: "Data", value: (r) => r.data_inicio },
      {
        header: "Tipo",
        value: (r) => EVENTO_LABELS[r.tipo_evento] ?? r.tipo_evento,
      },
      { header: "Motivo", value: (r) => r.motivo ?? "" },
      { header: "Documento", value: (r) => r.documento_referencia ?? "" },
    ]);
  };

  return (
    <div className="professional-detail-page mx-auto w-full max-w-[1600px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
          <Link to="/profissionais">
            <ArrowLeft className="mr-1 h-4 w-4" /> Voltar para profissionais
          </Link>
        </Button>
        <span className="rounded-full border border-border/70 bg-muted/45 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Ficha funcional · Consulta individual
        </span>
      </div>

      {loadingProf ? (
        <Card role="status" className="border-border/70 p-6">
          <p className="text-sm font-semibold text-foreground">Carregando ficha funcional…</p>
          <p className="mt-1 text-xs text-muted-foreground">Buscando os dados cadastrais disponíveis para este profissional.</p>
        </Card>
      ) : profissionalError ? (
        <Card role="alert" className="border-destructive/30 bg-destructive/5 p-5">
          <h2 className="text-sm font-semibold text-destructive">Não foi possível carregar a ficha funcional</h2>
          <p className="mt-1 text-sm text-muted-foreground">A consulta falhou. Tente novamente; o acesso continua sujeito às permissões e ao escopo já configurados.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => { void retryProfissional(); }}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" /> Tentar novamente
          </Button>
        </Card>
      ) : !profissional ? (
        <EmptyState
          title="Ficha funcional indisponível"
          description="O cadastro não foi localizado ou não está disponível para o seu acesso atual."
        />
      ) : (
        <>
          {headerData ? (
            <ProfissionalHeader p={headerData} />
          ) : (
            <PageHeader title="Ficha funcional" />
          )}

          <DossieToolbar
            filtro={filtroDossie}
            onFiltroChange={setFiltroDossie}
            onExport={handleExport}
          />
          <Tabs value={tab} onValueChange={setTab}>
        <div role="region" className="professional-detail-tabs-viewport" aria-label="Navegação da ficha funcional">
          <TabsList className="professional-detail-tabs-list" aria-label="Seções da ficha funcional">
          <TabsTrigger value="resumo">Resumo</TabsTrigger>
          <TabsTrigger value="trajetoria">Trajetória</TabsTrigger>
          <TabsTrigger value="dados">Dados Gerais</TabsTrigger>
          <TabsTrigger value="lotacao">Lotação</TabsTrigger>
          <TabsTrigger value="frequencias">Frequências</TabsTrigger>
          <TabsTrigger value="competencias">Competências</TabsTrigger>
          <TabsTrigger value="horas">Horas Extras</TabsTrigger>
          <TabsTrigger value="pendencias">Pendências</TabsTrigger>
          <TabsTrigger value="documentos">Documentos</TabsTrigger>
          <TabsTrigger value="observacoes">Observações</TabsTrigger>
          <TabsTrigger value="relatorios">Relatórios</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="resumo" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Resumo funcional" description="Visão consolidada dos indicadores, frequência e trajetória deste profissional." />
          <ResumoExecutivoGrid resumo={resumo} />
          <TimelineFuncional historico={historico} filtro={filtroDossie} />
        </TabsContent>
        <TabsContent value="trajetoria" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Trajetória funcional" description="Histórico de lotações e movimentações, organizado por período e evento." />
          <TrajetoriaTab historico={historico} linhas={linhasResumo ?? []} profissional={profissional} />
        </TabsContent>
        <TabsContent value="dados" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Dados gerais" description="Identificação, contato, vínculo e informações funcionais disponíveis no cadastro." />
          <DadosGeraisTab profissional={profissional} loading={loadingProf} />
        </TabsContent>
        <TabsContent value="lotacao" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Lotação e histórico" description="Local de exercício atual e eventos funcionais registrados para o profissional." />
          <LotacaoTab profissional={profissional} />
        </TabsContent>
        <TabsContent value="frequencias" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Frequências" description="Lançamentos por competência, unidade, situação e principais indicadores de frequência." />
          <FrequenciasTab profissionalId={id} />
        </TabsContent>
        <TabsContent value="competencias" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Competências" description="Consolidação dos lançamentos por mês, com quantidades aprovadas e pendentes." />
          <CompetenciasTab profissionalId={id} />
        </TabsContent>
        <TabsContent value="horas" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Horas e adicionais" description="Histórico de horas extras, adicional noturno, plantões e sobreaviso por competência." />
          <HorasExtrasTab profissionalId={id} />
        </TabsContent>
        <TabsContent value="pendencias" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Pendências" description="Acompanhamento das solicitações vinculadas aos lançamentos de frequência deste profissional." />
          <PendenciasTab profissionalId={id} />
        </TabsContent>
        <TabsContent value="documentos" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Documentos" description="Documentos assinados e registros disponíveis no cadastro individual." />
          <DocumentosContainer profissionalId={id} />
        </TabsContent>
        <TabsContent value="observacoes" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Observações e auditoria" description="Anotações administrativas e histórico de alterações do cadastro." />
          <ObservacoesContainer
            profissionalId={id}
            observacoes={profissional?.observacoes ?? null}
          />
        </TabsContent>
        <TabsContent value="relatorios" className="professional-detail-tab-content mt-4 space-y-4">
          <DossieSectionHeader title="Relatórios individuais" description="Acesso aos relatórios filtrados para este profissional e às opções de exportação." />
          <RelatoriosTab profissionalId={id} />
        </TabsContent>
      </Tabs>
        </>
      )}
    </div>
  );
}

/* =============================== Trajetória ============================== */

function useLookups(ids: {
  unidadeIds: string[];
  setorIds: string[];
  cargoIds: string[];
  funcaoIds: string[];
}) {
  const { unidadeIds, setorIds, cargoIds, funcaoIds } = ids;
  return useQuery({
    queryKey: [
      "dossie-lookups",
      unidadeIds.join(","),
      setorIds.join(","),
      cargoIds.join(","),
      funcaoIds.join(","),
    ],
    enabled: unidadeIds.length + setorIds.length + cargoIds.length + funcaoIds.length > 0,
    queryFn: async () => {
      const [u, s, c, f] = await Promise.all([
        unidadeIds.length
          ? supabase.from("unidades").select("id, nome, sigla").in("id", unidadeIds)
          : Promise.resolve({
              data: [] as { id: string; nome: string; sigla: string | null }[],
              error: null,
            }),
        setorIds.length
          ? supabase.from("setores").select("id, nome").in("id", setorIds)
          : Promise.resolve({ data: [] as { id: string; nome: string }[], error: null }),
        cargoIds.length
          ? supabase.from("cargos").select("id, nome").in("id", cargoIds)
          : Promise.resolve({ data: [] as { id: string; nome: string }[], error: null }),
        funcaoIds.length
          ? supabase.from("funcoes").select("id, nome").in("id", funcaoIds)
          : Promise.resolve({ data: [] as { id: string; nome: string }[], error: null }),
      ]);
      const toMap = <T extends { id: string }>(
        rows: T[] | null,
        val: (r: T) => string,
      ): LookupMap => new Map((rows ?? []).map((r) => [r.id, val(r)]));
      return {
        unidades: toMap(u.data, (r) => r.sigla ?? r.nome),
        setores: toMap(s.data, (r) => r.nome),
        cargos: toMap(c.data, (r) => r.nome),
        funcoes: toMap(f.data, (r) => r.nome),
      };
    },
  });
}

function TrajetoriaTab({
  historico, linhas, profissional,
}: {
  historico: HistoricoEvento[];
  linhas: LinhaFreq[];
  profissional: ProfDetail | null | undefined;
}) {
  const ids = useMemo(() => {
    const uniq = (arr: (string | null)[]) =>
      Array.from(new Set(arr.filter((x): x is string => !!x)));
    return {
      unidadeIds: uniq(historico.map((e) => e.unidade_novo_id)),
      setorIds: uniq(historico.map((e) => e.setor_novo_id)),
      cargoIds: uniq(historico.map((e) => e.cargo_novo_id)),
      funcaoIds: uniq(historico.map((e) => e.funcao_novo_id)),
    };
  }, [historico]);
  const { data: lookups, isLoading } = useLookups(ids);
  const empty: LookupMap = new Map();
  const linhaTempo = useMemo(() => montarLinhaTempoProfissional({
    historico,
    nomes: {
      unidades: lookups?.unidades ?? empty,
      setores: lookups?.setores ?? empty,
      cargos: lookups?.cargos ?? empty,
      funcoes: lookups?.funcoes ?? empty,
    },
    folhas: linhas.map((r) => ({
      id: r.id,
      ano: r.frequencias?.competencia_unidades?.competencias?.ano ?? null,
      mes: r.frequencias?.competencia_unidades?.competencias?.mes ?? null,
      tipo: r.frequencias?.tipo ?? r.fonte,
      unidadeNome: r.frequencias?.competencia_unidades?.unidades?.nome ?? null,
      setorNome: r.setor_nome ?? null,
      statusFolha: r.status_folha,
      diasTrabalhados: r.dias_trabalhados,
      ferias: r.ferias,
      licencas: r.licencas,
      licencaPremio: r.licenca_premio,
      atestado: r.atestado,
      afastamentos: r.afastamentos,
      faltas: Number(r.faltas_injustificadas ?? 0) + Number(r.faltas_justificadas ?? 0),
    })),
    atual: profissional ? {
      unidadeNome: profissional.unidade?.nome ?? null,
      setorNome: profissional.setor?.nome ?? null,
      cargoNome: profissional.cargo?.nome ?? null,
      funcaoNome: profissional.funcao?.nome ?? null,
      cargaHorariaSemanal: profissional.carga_horaria_semanal,
      status: profissional.status,
      situacaoFuncional: profissional.situacao_funcional,
      dataAdmissao: profissional.data_admissao,
    } : null,
  }), [historico, linhas, profissional, lookups]);
  return (
    <div className="space-y-4">
      <div>
        <h3 className="professional-detail-card-title mb-2 text-sm font-semibold">Linha do tempo</h3>
        <LinhaTempoProfissional itens={linhaTempo} />
      </div>
      <div>
        <h3 className="professional-detail-card-title mb-2 text-sm font-semibold">Histórico de lotações</h3>
        <LotacoesTable
          historico={historico}
          unidades={lookups?.unidades ?? empty}
          setores={lookups?.setores ?? empty}
          cargos={lookups?.cargos ?? empty}
          funcoes={lookups?.funcoes ?? empty}
          loading={isLoading}
        />
      </div>
      <div>
        <h3 className="professional-detail-card-title mb-2 text-sm font-semibold">Movimentações funcionais</h3>
        <MovimentacoesTable historico={historico} />
      </div>
    </div>
  );
}

/* ============================== Documentos ============================== */

function DocumentosContainer({ profissionalId }: { profissionalId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["prof-documentos", profissionalId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documentos_assinados")
        .select("*")
        .order("assinado_em", { ascending: false })
        .limit(200);
      if (error) throw error;
      
      const filtered = (data ?? []).filter(d => (d.metadata as any)?.profissional_id === profissionalId);
      
      return filtered.map(d => ({
        id: d.id,
        tipo: d.documento_tipo,
        descricao: d.nome_assinante + " - " + d.documento_tipo,
        assinado_em: d.assinado_em,
        assinado_por_nome: d.nome_assinante
      })) as DossieDocumento[];
    },
  });
  return <DossieDocumentosTab docs={data ?? []} loading={isLoading} />;
}

/* ============================== Observações ============================= */

function ObservacoesContainer({
  profissionalId,
  observacoes,
}: {
  profissionalId: string;
  observacoes: string | null;
}) {
  const { data: audit = [] } = useQuery({
    queryKey: ["prof-audit", profissionalId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_log")
        .select("id, operacao, ocorrido_em, usuario_email")
        .eq("tabela", "profissionais")
        .eq("registro_id", profissionalId)
        .order("ocorrido_em", { ascending: false })
        .limit(50);
      if (error) return [];
      return (data ?? []) as unknown as Array<{
        id: number;
        operacao: string;
        ocorrido_em: string;
        usuario_email: string | null;
      }>;
    },
  });
  return (
    <DossieObservacoesTab
      observacoes={observacoes}
      atualizacoes={audit.map((a) => ({
        id: a.id,
        data: a.ocorrido_em,
        responsavel: a.usuario_email,
        operacao: a.operacao,
      }))}
    />
  );
}

/* ============================= Dados Gerais ============================= */

type ProfDetail = NonNullable<Awaited<ReturnType<typeof loadNever>>>;

async function loadNever() {
  return null as unknown as {
    id: string;
    nome_completo: string;
    nome_social: string | null;
    cpf: string | null;
    matricula: string | null;
    email: string | null;
    telefone: string | null;
    data_nascimento: string | null;
    sexo: string | null;
    data_admissao: string | null;
    carga_horaria_semanal: number | null;
    status: string;
    observacoes: string | null;
    banco: string | null;
    agencia: string | null;
    conta_corrente: string | null;
    proj: number | null;
    h_p: number | null;
    c_h: number | null;
    jorn: number | null;
    conselho_classe: string | null;
    conselho_numero: string | null;
    conselho_uf: string | null;
    conselho_validade: string | null;
    situacao_funcional: string | null;
    secretaria: { nome: string; sigla: string | null } | null;
    unidade: { id: string; nome: string; sigla: string | null } | null;
    setor: { id: string; nome: string } | null;
    cargo: { nome: string } | null;
    funcao: { nome: string } | null;
    vinculo: { nome: string; natureza: string | null } | null;
    gestor:
      | { id: string; nome_completo: string; matricula: string | null }
      | Array<{ id: string; nome_completo: string; matricula: string | null }>
      | null;
  };
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  const display = value === null || value === undefined || value === "" ? "—" : value;
  return (
    <div className="professional-detail-field">
      <span className="professional-detail-field-label">{label}</span>
      <div className="professional-detail-field-value">{display}</div>
    </div>
  );
}

function FinanceiroAgiliCard({ p }: { p: ProfDetail }) {
  const { has } = usePermissions();
  if (!has("profissional.editar_dados_agili")) return null;
  return (
    <Card className="professional-detail-info-card p-4">
      <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Financeiro (Ágili)</h3>
      <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Banco" value={p.banco} />
        <Field label="Agência" value={p.agencia} />
        <Field label="Conta" value={p.conta_corrente} />
        <Field label="Proj" value={p.proj} />
        <Field label="H.P" value={p.h_p} />
        <Field label="C.H" value={p.c_h} />
        <Field label="Jorn" value={p.jorn} />
      </div>
    </Card>
  );
}

const SITUACAO_FUNCIONAL_DETAIL_LABEL: Record<string, string> = {
  ativo: "Ativo",
  licenca: "Licença",
  ferias: "Férias",
  cedido: "Cedido",
  disposicao: "Servidor(a) à Disposição da Administração Pública",
  exoneracao_pedido: "Exoneração a Pedido",
  afastado: "Afastado",
  desligado: "Desligado",
};

function DadosFuncionaisCard({ p }: { p: ProfDetail }) {
  const gestor = Array.isArray(p.gestor) ? (p.gestor[0] ?? null) : p.gestor;
  const hasAnything =
    p.conselho_classe ||
    p.conselho_numero ||
    p.conselho_uf ||
    p.conselho_validade ||
    p.situacao_funcional ||
    gestor;
  if (!hasAnything) return null;
  const situacaoLabel = p.situacao_funcional
    ? (SITUACAO_FUNCIONAL_DETAIL_LABEL[p.situacao_funcional] ?? p.situacao_funcional)
    : null;
  return (
    <Card className="professional-detail-info-card p-4">
      <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Dados Funcionais</h3>
      <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Situação funcional" value={situacaoLabel} />
        <Field
          label="Gestor imediato"
          value={
            gestor
              ? `${gestor.matricula ? gestor.matricula + " - " : ""}${gestor.nome_completo}`
              : null
          }
        />
        <Field label="Conselho" value={p.conselho_classe} />
        <Field label="Nº conselho" value={p.conselho_numero} />
        <Field label="UF conselho" value={p.conselho_uf} />
        <Field label="Validade conselho" value={fmtDate(p.conselho_validade)} />
      </div>
    </Card>
  );
}

function DadosGeraisTab({
  profissional,
  loading,
}: {
  profissional: ProfDetail | null | undefined;
  loading: boolean;
}) {
  if (loading) return <Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>;
  if (!profissional) return <EmptyState title="Profissional não encontrado" />;
  const p = profissional;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card className="professional-detail-info-card p-4">
        <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Identificação</h3>
        <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Nome" value={p.nome_completo} />
          <Field label="Nome social" value={p.nome_social} />
          <Field label="CPF" value={p.cpf ? fmtCPF(p.cpf) : "-"} />
          <Field label="Matrícula" value={p.matricula} />
          <Field label="Data nasc." value={fmtDate(p.data_nascimento)} />
          <Field label="Sexo" value={p.sexo} />
          <Field label="Status" value={<Badge variant="secondary">{p.status}</Badge>} />
          <Field label="Admissão" value={fmtDate(p.data_admissao)} />
        </div>
      </Card>
      <Card className="professional-detail-info-card p-4">
        <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Contato</h3>
        <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="E-mail" value={p.email} />
          <Field label="Telefone" value={p.telefone} />
        </div>
      </Card>
      <Card className="professional-detail-info-card p-4">
        <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Vínculo funcional</h3>
        <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Cargo" value={p.cargo?.nome} />
          <Field label="Função" value={p.funcao?.nome} />
          <Field label="Vínculo" value={p.vinculo?.nome} />
          <Field label="Natureza" value={p.vinculo?.natureza} />
          <Field label="CH semanal" value={p.carga_horaria_semanal} />
        </div>
      </Card>
      <DadosFuncionaisCard p={p} />
      <FinanceiroAgiliCard p={p} />
      {p.observacoes && (
        <Card className="professional-detail-info-card p-4 md:col-span-2">
          <h3 className="professional-detail-card-title mb-2 text-sm font-semibold">Observações</h3>
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{p.observacoes}</p>
        </Card>
      )}
    </div>
  );
}

/* =============================== Lotação ================================ */

function LotacaoTab({ profissional }: { profissional: ProfDetail | null | undefined }) {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { has } = usePermissions();
  const canManage = has("historico.gerenciar");
  const askConfirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);

  const { data: eventos, isLoading } = useQuery({
    queryKey: ["historico", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissional_historico_funcional")
        .select("*")
        .eq("profissional_id", id)
        .is("deleted_at", null)
        .order("data_inicio", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: async (f: FormState) => {
      if (!f.data_inicio) throw new Error("Data de início é obrigatória");
      const { error } = await supabase.from("profissional_historico_funcional").insert({
        profissional_id: id,
        tipo_evento: f.tipo_evento,
        data_inicio: f.data_inicio,
        data_fim: f.data_fim || null,
        motivo: f.motivo.trim() || null,
        documento_referencia: f.documento_referencia.trim() || null,
        observacoes: f.observacoes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Evento registrado");
      setOpen(false);
      setForm(EMPTY);
      qc.invalidateQueries({ queryKey: ["historico", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (eventoId: string) => {
      const { error } = await supabase
        .from("profissional_historico_funcional")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", eventoId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Evento removido");
      qc.invalidateQueries({ queryKey: ["historico", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <Card className="professional-detail-info-card p-4">
        <h3 className="professional-detail-card-title mb-3 text-sm font-semibold">Lotação atual</h3>
        <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          <Field label="Secretaria" value={profissional?.secretaria?.nome} />
          <Field
            label="Unidade"
            value={
              profissional?.unidade
                ? (profissional.unidade.sigla ?? profissional.unidade.nome)
                : "-"
            }
          />
          <Field label="Setor" value={profissional?.setor?.nome} />
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Histórico funcional</h3>
        {canManage && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="mr-1 h-4 w-4" /> Novo evento
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Registrar evento</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label>Tipo de evento *</Label>
                  <Select
                    value={form.tipo_evento}
                    onValueChange={(v: TipoEvento) => setForm({ ...form, tipo_evento: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(EVENTO_LABEL) as TipoEvento[]).map((t) => (
                        <SelectItem key={t} value={t}>
                          {EVENTO_LABEL[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="professional-detail-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Data de início *</Label>
                    <Input
                      type="date"
                      value={form.data_inicio}
                      onChange={(e) => setForm({ ...form, data_inicio: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Data de fim</Label>
                    <Input
                      type="date"
                      value={form.data_fim}
                      onChange={(e) => setForm({ ...form, data_fim: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <Label>Motivo</Label>
                  <Input
                    value={form.motivo}
                    onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Documento de referência</Label>
                  <Input
                    value={form.documento_referencia}
                    onChange={(e) => setForm({ ...form, documento_referencia: e.target.value })}
                    placeholder="Portaria nº..."
                  />
                </div>
                <div>
                  <Label>Observações</Label>
                  <Textarea
                    rows={2}
                    value={form.observacoes}
                    onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
                <Button onClick={() => create.mutate(form)} disabled={create.isPending}>
                  {create.isPending ? "Salvando..." : "Registrar"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card className="professional-detail-info-card overflow-hidden">
        {isLoading ? (
          <div className="p-6 text-center text-sm text-muted-foreground">Carregando...</div>
        ) : !eventos?.length ? (
          <EmptyState title="Nenhum evento registrado" />
        ) : (
          <ol className="divide-y">
            {eventos.map((ev) => (
              <li key={ev.id} className="professional-detail-history-item p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">
                        {EVENTO_LABEL[ev.tipo_evento as TipoEvento]}
                      </Badge>
                      <span className="text-sm font-medium">
                        {fmtDate(ev.data_inicio)}
                        {ev.data_fim ? ` → ${fmtDate(ev.data_fim)}` : ""}
                      </span>
                    </div>
                    {ev.motivo && <p className="mt-1 text-sm">{ev.motivo}</p>}
                    {ev.documento_referencia && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Ref.: {ev.documento_referencia}
                      </p>
                    )}
                    {ev.observacoes && (
                      <p className="mt-1 text-xs text-muted-foreground">{ev.observacoes}</p>
                    )}
                  </div>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Remover evento"
                      onClick={() => {
                        void (async () => {
                          const ok = await askConfirm({
                            title: "Remover este evento?",
                            tone: "destructive",
                            confirmLabel: "Remover",
                          });
                          if (ok) remove.mutate(ev.id);
                        })();
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

/* ==================== Query compartilhada de frequências ==================== */

type LinhaFreq = {
  id: string;
  fonte: "efetivos" | "contratados";
  folha_id: string | null;
  competencia_id: string | null;
  unidade_id: string | null;
  status_folha: string | null;
  status_linha: string;
  dias_trabalhados: number | null;
  faltas_justificadas: number | null;
  faltas_injustificadas: number | null;
  atestado: number | null;
  he_50: number | null;
  he_100: number | null;
  adicional_noturno: number | null;
  plantoes_extras: number | null;
  sobreaviso: number | null;
  incentivo: number | null;
  ferias: number | null;
  licencas?: number | null;
  afastamentos?: number | null;
  setor_nome?: string | null;
  licenca_premio: number | null;
  horas_extras: number | null;
  frequencias: {
    id: string;
    tipo: string;
    status: string;
    competencia_unidades: {
      unidade_id: string;
      unidades: { id: string; nome: string; sigla: string | null } | null;
      competencias: { id: string; ano: number; mes: number } | null;
    } | null;
  } | null;
};

function useLinhasFrequencia(profissionalId: string) {
  return useQuery({
    queryKey: ["prof-detail-linhas", profissionalId],
    queryFn: async () => {
      const { data: efetivos, error: efetivosErr } = await supabase
        .from("frequencia_profissional")
        .select(
          `id, status_linha, dias_trabalhados, faltas_justificadas, faltas_injustificadas, atestado,
           he_50, he_100, adicional_noturno, plantoes_extras, sobreaviso, incentivo,
           ferias, licencas, afastamentos, licenca_premio, horas_extras,
           frequencias!inner(
             id, tipo, status, setor_id, setores:setor_id(nome),
             competencia_unidades!inner(
               unidade_id,
               unidades!inner(id, nome, sigla),
               competencias!inner(id, ano, mes)
             )
           )`,
        )
        .is("deleted_at", null)
        .eq("profissional_id", profissionalId)
        .limit(500);
      if (efetivosErr) throw efetivosErr;

      const { data: contratados, error: contratadosErr } = await supabase
        .from("frequencias_contratados")
        .select(
          "id, status, dias_trabalhados, dias_falta, atestado, he_50, he_100, adn, plantoes, sobreaviso, incentivo, competencia_id, unidade_id",
        )
        .is("deleted_at", null)
        .eq("profissional_id", profissionalId)
        .limit(500);
      if (contratadosErr) throw contratadosErr;

      const unidadeIds = [...new Set((contratados ?? []).map((r: any) => r.unidade_id as string))];
      const competenciaIds = [...new Set((contratados ?? []).map((r: any) => r.competencia_id as string))];

      let unidades: any[] = [];
      if (unidadeIds.length) {
        const { data, error } = await supabase.from("unidades").select("id, nome, sigla").in("id", unidadeIds);
        if (error) throw error;
        unidades = data ?? [];
      }

      let competencias: any[] = [];
      if (competenciaIds.length) {
        const { data, error } = await supabase.from("competencias").select("id, ano, mes").in("id", competenciaIds);
        if (error) throw error;
        competencias = data ?? [];
      }

      const unidadePorId = new Map<string, any>();
      for (const unidade of unidades) unidadePorId.set(unidade.id, unidade);
      const competenciaPorId = new Map<string, any>();
      for (const competencia of competencias) competenciaPorId.set(competencia.id, competencia);

      const linhasEfetivos: LinhaFreq[] = (efetivos ?? []).map((r: any) => {
        const competencia = r.frequencias?.competencia_unidades?.competencias;
        const unidadeId = r.frequencias?.competencia_unidades?.unidade_id ?? null;
        return {
          ...r,
          id: "efetivos-" + r.id,
          fonte: "efetivos" as const,
          folha_id: r.frequencias?.id ?? null,
          setor_nome: r.frequencias?.setores?.nome ?? null,
          competencia_id: competencia?.id ?? null,
          unidade_id: unidadeId,
          status_folha: r.frequencias?.status ?? null,
        };
      });

      const linhasContratados: LinhaFreq[] = (contratados ?? []).map((r: any) => {
        const unidade = unidadePorId.get(r.unidade_id);
        const competencia = competenciaPorId.get(r.competencia_id);
        const status = String(r.status ?? "rascunho");
        return {
          id: "contratados-" + r.id,
          fonte: "contratados" as const,
          folha_id: null,
          competencia_id: r.competencia_id,
          unidade_id: r.unidade_id,
          status_folha: status,
          status_linha: status,
          dias_trabalhados: r.dias_trabalhados ?? null,
          faltas_justificadas: 0,
          faltas_injustificadas: r.dias_falta ?? null,
          atestado: r.atestado ?? null,
          he_50: r.he_50 ?? null,
          he_100: r.he_100 ?? null,
          adicional_noturno: r.adn ?? null,
          plantoes_extras: r.plantoes ?? null,
          sobreaviso: r.sobreaviso ?? null,
          incentivo: r.incentivo ?? null,
          ferias: null,
          licenca_premio: null,
          horas_extras: null,
          frequencias: {
            id: "contratados-" + r.id,
            tipo: "contratados",
            status,
            competencia_unidades: {
              unidade_id: r.unidade_id,
              unidades: unidade
                ? { id: unidade.id, nome: unidade.nome, sigla: unidade.sigla ?? null }
                : null,
              competencias: competencia
                ? { id: competencia.id, ano: competencia.ano, mes: competencia.mes }
                : null,
            },
          },
        };
      });

      return [...linhasEfetivos, ...linhasContratados];
    },
  });
}


function labelComp(c: { ano: number; mes: number } | null | undefined) {
  if (!c) return "-";
  return `${MES_LABEL[c.mes - 1]}/${c.ano}`;
}

/* ============================== Frequências ============================== */

function FrequenciasTab({ profissionalId }: { profissionalId: string }) {
  const { data: rows, isLoading } = useLinhasFrequencia(profissionalId);
  const list = useMemo(
    () =>
      (rows ?? []).slice().sort((a, b) => {
        const ca = a.frequencias?.competencia_unidades?.competencias;
        const cb = b.frequencias?.competencia_unidades?.competencias;
        if (!ca || !cb) return 0;
        return cb.ano * 12 + cb.mes - (ca.ano * 12 + ca.mes);
      }),
    [rows],
  );

  const columns: DataTableColumn<LinhaFreq>[] = [
    {
      key: "comp",
      header: "Competência",
      cell: (r) => labelComp(r.frequencias?.competencia_unidades?.competencias),
    },
    { key: "tipo", header: "Tipo", cell: (r) => r.frequencias?.tipo ?? "-" },
    {
      key: "unidade",
      header: "Unidade de atuação",
      cell: (r) =>
        r.frequencias?.competencia_unidades?.unidades?.sigla ??
        r.frequencias?.competencia_unidades?.unidades?.nome ??
        "-",
    },
    {
      key: "statusFolha",
      header: "Status da folha/registro",
      cell: (r) => <Badge variant="secondary">{String(r.status_folha ?? "-").replaceAll("_", " ")}</Badge>,
    },
    {
      key: "status",
      header: "Status do lançamento",
      cell: (r) => <Badge variant="secondary">{String(r.status_linha ?? "-").replaceAll("_", " ")}</Badge>,
    },
    { key: "dias", header: "Dias trabalhados", cell: (r) => fmtNum(r.dias_trabalhados) },
    {
      key: "faltas",
      header: "Faltas",
      cell: (r) => fmtNum(Number(r.faltas_injustificadas ?? 0) + Number(r.faltas_justificadas ?? 0)),
    },
    { key: "he50", header: "HE 50%", cell: (r) => fmtNum(r.he_50) },
    { key: "he100", header: "HE 100%", cell: (r) => fmtNum(r.he_100) },
    { key: "plan", header: "Plantões", cell: (r) => fmtNum(r.plantoes_extras) },
    { key: "incentivo", header: "Incentivo", cell: (r) => fmtNum(r.incentivo) },
    {
      key: "folha",
      header: "Atalho",
      cell: (r) =>
        r.fonte === "efetivos" && r.folha_id ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/frequencias/$id" params={{ id: r.folha_id }}>
              Visualizar / baixar
            </Link>
          </Button>
        ) : r.fonte === "contratados" && r.competencia_id && r.unidade_id ? (
          <Button asChild size="sm" variant="outline">
            <Link
              to="/frequencia/contratados"
              search={{ competenciaId: r.competencia_id, unidadeId: r.unidade_id }}
            >
              Visualizar / baixar
            </Link>
          </Button>
        ) : (
          "-"
        ),
    },
  ];

  return (
    <DataTable<LinhaFreq>
      columns={columns}
      rows={list}
      getRowKey={(r) => r.id}
      loading={isLoading}
      emptyTitle="Sem lançamentos de frequência"
      emptyDescription="Este profissional ainda não aparece em nenhuma folha."
    />
  );
}

/* ============================= Competências ============================= */

function CompetenciasTab({ profissionalId }: { profissionalId: string }) {
  const { data: rows, isLoading } = useLinhasFrequencia(profissionalId);

  type CompAgg = {
    key: string;
    ano: number;
    mes: number;
    folhas: number;
    aprovadas: number;
    pendentes: number;
  };
  const list = useMemo<CompAgg[]>(() => {
    const map = new Map<string, CompAgg>();
    for (const r of rows ?? []) {
      const c = r.frequencias?.competencia_unidades?.competencias;
      if (!c) continue;
      const key = `${c.ano}-${c.mes}`;
      const cur = map.get(key) ?? {
        key,
        ano: c.ano,
        mes: c.mes,
        folhas: 0,
        aprovadas: 0,
        pendentes: 0,
      };
      cur.folhas += 1;
      if (r.status_linha === "aprovada") cur.aprovadas += 1;
      if (r.status_linha === "pendente") cur.pendentes += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.ano * 12 + b.mes - (a.ano * 12 + a.mes));
  }, [rows]);

  const columns: DataTableColumn<CompAgg>[] = [
    { key: "comp", header: "Competência", cell: (r) => `${MES_LABEL[r.mes - 1]}/${r.ano}` },
    { key: "folhas", header: "Folhas", cell: (r) => r.folhas },
    { key: "aprov", header: "Aprovadas", cell: (r) => r.aprovadas },
    { key: "pend", header: "Pendentes", cell: (r) => r.pendentes },
  ];

  return (
    <DataTable<CompAgg>
      columns={columns}
      rows={list}
      getRowKey={(r) => r.key}
      loading={isLoading}
      emptyTitle="Nenhuma competência com lançamentos"
    />
  );
}

/* ============================== Horas Extras ============================= */

function HorasExtrasTab({ profissionalId }: { profissionalId: string }) {
  const { data: rows, isLoading } = useLinhasFrequencia(profissionalId);

  type HeAgg = {
    key: string;
    ano: number;
    mes: number;
    he_50: number;
    he_100: number;
    adn: number;
    plantoes: number;
    sobreaviso: number;
    total: number;
  };
  const list = useMemo<HeAgg[]>(() => {
    const map = new Map<string, HeAgg>();
    for (const r of rows ?? []) {
      const c = r.frequencias?.competencia_unidades?.competencias;
      if (!c) continue;
      const key = `${c.ano}-${c.mes}`;
      const cur = map.get(key) ?? {
        key,
        ano: c.ano,
        mes: c.mes,
        he_50: 0,
        he_100: 0,
        adn: 0,
        plantoes: 0,
        sobreaviso: 0,
        total: 0,
      };
      const he50 = Number(r.he_50 ?? 0);
      const he100 = Number(r.he_100 ?? 0);
      cur.he_50 += he50;
      cur.he_100 += he100;
      cur.adn += Number(r.adicional_noturno ?? 0);
      cur.plantoes += Number(r.plantoes_extras ?? 0);
      cur.sobreaviso += Number(r.sobreaviso ?? 0);
      cur.total += he50 + he100;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.ano * 12 + b.mes - (a.ano * 12 + a.mes));
  }, [rows]);

  const columns: DataTableColumn<HeAgg>[] = [
    { key: "comp", header: "Competência", cell: (r) => `${MES_LABEL[r.mes - 1]}/${r.ano}` },
    { key: "he50", header: "HE 50%", cell: (r) => fmtNum(r.he_50) },
    { key: "he100", header: "HE 100%", cell: (r) => fmtNum(r.he_100) },
    { key: "adn", header: "Adic. noturno", cell: (r) => fmtNum(r.adn) },
    { key: "plan", header: "Plantões", cell: (r) => fmtNum(r.plantoes) },
    { key: "sob", header: "Sobreaviso", cell: (r) => fmtNum(r.sobreaviso) },
    { key: "total", header: "Total HE", cell: (r) => fmtNum(r.total) },
  ];

  return (
    <DataTable<HeAgg>
      columns={columns}
      rows={list}
      getRowKey={(r) => r.key}
      loading={isLoading}
      emptyTitle="Sem horas extras registradas"
    />
  );
}

/* ============================== Pendências ============================== */

type PendRow = {
  id: string;
  titulo: string;
  descricao: string | null;
  status: StatusPend;
  created_at: string;
  data_resposta: string | null;
  data_resolucao: string | null;
  frequencia_profissional: {
    frequencias: {
      competencia_unidades: {
        competencias: { ano: number; mes: number } | null;
      } | null;
    } | null;
  } | null;
};

function PendenciasTab({ profissionalId }: { profissionalId: string }) {
  const { data: pends, isLoading } = useQuery({
    queryKey: ["prof-detail-pendencias", profissionalId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("frequencia_pendencias")
        .select(
          `id, titulo, descricao, status, created_at, data_resposta, data_resolucao,
           frequencia_profissional!inner(
             profissional_id,
             frequencias!inner(
               competencia_unidades!inner(
                 competencias!inner(ano, mes)
               )
             )
           )`,
        )
        .is("deleted_at", null)
        .eq("frequencia_profissional.profissional_id", profissionalId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as unknown as PendRow[];
    },
  });

  const columns: DataTableColumn<PendRow>[] = [
    {
      key: "comp",
      header: "Competência",
      cell: (r) =>
        labelComp(r.frequencia_profissional?.frequencias?.competencia_unidades?.competencias),
    },
    {
      key: "titulo",
      header: "Título",
      cell: (r) => <span className="font-medium">{r.titulo}</span>,
    },
    {
      key: "descricao",
      header: "Descrição",
      cell: (r) => (
        <span className="line-clamp-2 text-xs text-muted-foreground">{r.descricao ?? "-"}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <Badge variant="secondary">{r.status}</Badge>,
    },
    { key: "criada", header: "Aberta em", cell: (r) => fmtDate(r.created_at) },
  ];

  return (
    <DataTable<PendRow>
      columns={columns}
      rows={pends ?? []}
      getRowKey={(r) => r.id}
      loading={isLoading}
      emptyTitle="Nenhuma pendência"
      emptyDescription="Este profissional não tem pendências de frequência abertas ou históricas."
    />
  );
}

/* ============================== Relatórios ============================== */

function RelatoriosTab({ profissionalId }: { profissionalId: string }) {
  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <FileBarChart className="mt-1 h-5 w-5 text-muted-foreground" />
        <div className="flex-1">
          <h3 className="text-sm font-semibold">Relatórios do profissional</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Abre a tela de <strong>Relatórios por Profissional</strong> já com este profissional
            pré-selecionado. Escolha ali as competências (de/até) e exporte em PDF ou Excel.
          </p>
          <div className="mt-3">
            <Button asChild size="sm">
              <Link to="/relatorios-profissional" search={{ profissionalId }}>
                Abrir relatórios
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
