import type { ReactNode, CSSProperties } from "react";
import { useState, useMemo, useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  XCircle,
  Info as InfoIcon,
  Users,
  User,
  ExternalLink,
  Filter as FilterIcon,
} from "lucide-react";
import { ReviewNavigation, type ReviewNavigationProps } from "@/components/frequencias/review-navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusBadge } from "@/components/shared";
import { cn } from "@/lib/utils";
import { segmentosDestaque } from "@/lib/frequency-grid-bulk";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  ALERTA_LABEL,
  SITUACAO_LABEL,
  SITUACAO_ORDER,
  contarSituacoes,
  derivarAlertas,
  derivarElegibilidadePiso,
  derivarSituacao,
  overrideSituacaoFolha,
  situacaoExigePeriodo,
  type Elegibilidade,
  type ProfConferencia,
  type ResumoSituacao,
  type SituacaoFuncional,
} from "@/lib/situacao-funcional";

/* ---------------------------------------------------------------------- */
/* SituacaoBadge — reutiliza o registry central `status.ts` domínio       */
/* `profissional`, mantendo padrão visual do sistema.                     */
/* ---------------------------------------------------------------------- */
export function SituacaoBadge({ prof, className }: { prof: ProfConferencia; className?: string }) {
  const s = derivarSituacao(prof);
  return <StatusBadge domain="profissional" value={s} className={className} />;
}

/* ---------------------------------------------------------------------- */
/* SituacaoResumo — KPIs de topo por situação funcional.                  */
/* ---------------------------------------------------------------------- */
function KpiChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "ok" | "warn" | "info" | "danger" | "muted";
}) {
  const toneMap: Record<string, string> = {
    ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    warn: "bg-amber-50 text-amber-700 ring-amber-200",
    info: "bg-sky-50 text-sky-700 ring-sky-200",
    danger: "bg-red-50 text-red-700 ring-red-200",
    muted: "bg-slate-50 text-slate-700 ring-slate-200",
  };
  return (
    <div
      className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1", toneMap[tone])}
    >
      <span className="tabular-nums text-lg font-semibold">{value}</span>
      <span className="text-xs opacity-80">{label}</span>
    </div>
  );
}

export function SituacaoResumo({ rows }: { rows: ProfConferencia[] }) {
  const r: ResumoSituacao = useMemo(() => contarSituacoes(rows), [rows]);
  return (
    <div className="flex flex-wrap gap-2">
      <KpiChip label="Total" value={r.total} tone="muted" />
      <KpiChip label="Ativos" value={r.ativos} tone="ok" />
      <KpiChip label="Férias" value={r.ferias} tone="info" />
      <KpiChip label="Licença" value={r.licenca} tone="warn" />
      <KpiChip label="Afastados" value={r.afastados} tone="warn" />
      <KpiChip label="Desligados" value={r.desligados} tone="danger" />
      <KpiChip label="Com pendência" value={r.pendencias} tone="warn" />
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* SituacaoFilter — filtro rápido por situação funcional.                 */
/* ---------------------------------------------------------------------- */
export type SituacaoFilterValue = "todas" | SituacaoFuncional;

export function SituacaoFilter({
  value,
  onChange,
  className,
}: {
  value: SituacaoFilterValue;
  onChange: (v: SituacaoFilterValue) => void;
  className?: string;
}) {
  const opts: Array<{ id: SituacaoFilterValue; label: string }> = [
    { id: "todas", label: "Todas as situações" },
    ...SITUACAO_ORDER.map((s) => ({ id: s, label: SITUACAO_LABEL[s] })),
  ];
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <FilterIcon className="mr-0.5 h-3.5 w-3.5 text-muted-foreground" />
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs ring-1 transition",
            value === o.id
              ? "bg-primary text-primary-foreground ring-primary"
              : "bg-card text-foreground ring-border hover:bg-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* ElegibilidadePisoBadge                                                 */
/* ---------------------------------------------------------------------- */
export function ElegibilidadePisoBadge({ prof }: { prof: ProfConferencia }) {
  const e = derivarElegibilidadePiso(prof);
  const meta: Record<
    Elegibilidade,
    { label: string; className: string; icon: ReactNode; tip: string }
  > = {
    elegivel: {
      label: "Elegível",
      className: "bg-emerald-50 text-emerald-700 ring-emerald-200",
      icon: <CheckCircle2 className="h-3 w-3" />,
      tip: "Cargo de enfermagem, sem pendências cadastrais que impeçam a complementação.",
    },
    revisar: {
      label: "Revisar",
      className: "bg-amber-50 text-amber-700 ring-amber-200",
      icon: <AlertTriangle className="h-3 w-3" />,
      tip: "Elegível pelo cargo, mas requer conferência (situação funcional ou pendência cadastral).",
    },
    nao_elegivel: {
      label: "Não elegível",
      className: "bg-slate-50 text-slate-600 ring-slate-200",
      icon: <MinusCircle className="h-3 w-3" />,
      tip: "Cargo fora do escopo do Piso Nacional da Enfermagem.",
    },
  };
  const m = meta[e];
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ring-1",
              m.className,
            )}
          >
            {m.icon}
            {m.label}
          </span>
        </TooltipTrigger>
        <TooltipContent>{m.tip}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/* ---------------------------------------------------------------------- */
/* ProfissionalNomeCell — nome com tooltip rico e clique → drawer dossiê. */
/* ---------------------------------------------------------------------- */
export function ProfissionalNomeCell({
  prof,
  onOpenDossie,
  secondary,
  showAlerts = true,
  tooltipMeta,
  destaqueBusca,
}: {
  prof: ProfConferencia;
  onOpenDossie?: (p: ProfConferencia) => void;
  secondary?: ReactNode;
  showAlerts?: boolean;
  tooltipMeta?: ReactNode;
  /** Termo da busca da grade: destaca a ocorrência no nome (sem acento/caixa). */
  destaqueBusca?: string;
}) {
  const alertas = derivarAlertas(prof);
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => onOpenDossie?.(prof)}
            className="text-left"
            aria-label={`Abrir dossiê funcional de ${prof.nome ?? "profissional"}`}
            title="Abrir dossiê funcional"
            style={{
              color: "#2563EB",
              fontWeight: 600,
              cursor: "pointer",
              textDecoration: "underline",
              background: "transparent",
              padding: 0,
            }}
          >
            <div style={{ color: "#2563EB", fontWeight: 600, textDecoration: "underline" }}>
              {destaqueBusca?.trim()
                ? segmentosDestaque(prof.nome ?? "—", destaqueBusca).map((segmento, indice) =>
                    segmento.destaque ? (
                      <mark key={indice} className="rounded-sm bg-amber-300/70 px-px text-inherit dark:bg-amber-400/40">
                        {segmento.texto}
                      </mark>
                    ) : (
                      <span key={indice}>{segmento.texto}</span>
                    ),
                  )
                : (prof.nome ?? "—")}
            </div>
            {secondary && (
              <div
                className="text-[11px]"
                style={{ color: "#475569", textDecoration: "none", fontWeight: 500 }}
              >
                {secondary}
              </div>
            )}
            {showAlerts && alertas.length > 0 && (
              <div className="frequency-sheet-professional-alert">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {alertas.length} pendência{alertas.length > 1 ? "s" : ""} cadastral
                {alertas.length > 1 ? "is" : ""}
              </div>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <div className="space-y-1 text-xs">
            <div>
              <strong>{prof.nome ?? "—"}</strong>
            </div>
            {prof.matricula && <div>Matrícula: {prof.matricula}</div>}
            {prof.cpf && <div>CPF: {prof.cpf}</div>}
            {prof.cargo && <div>Cargo: {prof.cargo}</div>}
            {prof.setor && <div>Setor: {prof.setor}</div>}
            {tooltipMeta && <div>Unidade: {tooltipMeta}</div>}
            <div>Situação: {SITUACAO_LABEL[derivarSituacao(prof)]}</div>
            {alertas.length > 0 && (
              <div className="mt-1 border-t pt-1 text-amber-600">
                {alertas.map((a) => (
                  <div key={a}>• {ALERTA_LABEL[a]}</div>
                ))}
              </div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/* ---------------------------------------------------------------------- */
/* DossieDrawer — painel lateral com resumo funcional + link cadastro.    */
/* ---------------------------------------------------------------------- */
export function DossieDrawer({
  prof,
  open,
  onOpenChange,
}: {
  prof: ProfConferencia | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  if (!prof) return null;
  const alertas = derivarAlertas(prof);
  const eleg = derivarElegibilidadePiso(prof);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <User className="h-4 w-4" /> {prof.nome ?? "Profissional"}
          </SheetTitle>
          <SheetDescription>Dossiê funcional resumido</SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <Info label="Matrícula" value={prof.matricula ?? "—"} mono />
            <Info label="CPF" value={prof.cpf ?? "—"} mono />
            <Info label="Cargo" value={prof.cargo ?? "—"} />
            <Info label="Função" value={prof.funcao ?? "—"} />
            <Info label="Setor" value={prof.setor ?? "—"} />
            <Info label="Vínculo" value={prof.vinculo ?? "—"} />
          </div>

          <div>
            <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
              Situação
            </div>
            <div className="flex items-center gap-2">
              <SituacaoBadge prof={prof} />
              <ElegibilidadePisoBadge prof={prof} />
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
              Dados bancários
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Info label="Banco" value={prof.banco ?? "—"} />
              <Info label="Agência" value={prof.agencia ?? "—"} mono />
              <Info label="Conta" value={prof.conta_corrente ?? "—"} mono />
            </div>
          </div>

          {alertas.length > 0 && (
            <div className="rounded-md border border-amber-300/60 bg-amber-50 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" />
                Pendências cadastrais
              </div>
              <ul className="space-y-0.5 text-xs text-amber-800">
                {alertas.map((a) => (
                  <li key={a}>• {ALERTA_LABEL[a]}</li>
                ))}
              </ul>
            </div>
          )}

          {eleg === "revisar" && (
            <div className="rounded-md border border-sky-300/60 bg-sky-50 p-3 text-xs text-sky-800">
              <InfoIcon className="mr-1 inline h-3 w-3" />
              Cargo elegível ao Piso da Enfermagem, mas requer conferência antes do repasse.
            </div>
          )}

          <div className="pt-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/profissionais/$id" params={{ id: prof.id }}>
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Abrir cadastro completo
              </Link>
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Info({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("text-sm text-slate-900", mono && "font-mono")}>{value}</div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* AlertasDrawer — consolidação de alertas de todas as linhas visíveis.   */
/* ---------------------------------------------------------------------- */
export function AlertasBotao({
  rows,
  onSelectProfissional,
}: {
  rows: ProfConferencia[];
  onSelectProfissional?: (p: ProfConferencia) => void;
}) {
  const [open, setOpen] = useState(false);
  const items = useMemo(
    () =>
      rows
        .map((p) => ({ p, alertas: derivarAlertas(p) }))
        .filter((x) => x.alertas.length > 0)
        .sort((a, b) => b.alertas.length - a.alertas.length),
    [rows],
  );

  const total = items.reduce((acc, it) => acc + it.alertas.length, 0);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className={cn(
          items.length > 0 && "border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100",
        )}
      >
        <AlertTriangle className="mr-1.5 h-4 w-4" />
        {items.length === 0
          ? "Sem alertas"
          : `${items.length} profissional${items.length > 1 ? "is" : ""} com alertas`}
        {total > 0 && (
          <Badge variant="outline" className="ml-2 bg-card/70">
            {total}
          </Badge>
        )}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Alertas gerenciais
            </SheetTitle>
            <SheetDescription>
              {items.length === 0
                ? "Nenhum profissional com pendências cadastrais nesta tela."
                : `${items.length} profissional${items.length > 1 ? "is" : ""} com ${total} alerta${total > 1 ? "s" : ""}.`}
            </SheetDescription>
          </SheetHeader>

          <div className="mt-4 space-y-3">
            {items.map(({ p, alertas }) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelectProfissional?.(p);
                }}
                className="block w-full rounded-md border p-3 text-left hover:bg-accent/50"
              >
                <div className="flex items-center justify-between">
                  <div className="font-medium text-slate-900">{p.nome ?? "—"}</div>
                  <SituacaoBadge prof={p} />
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {p.matricula ? `Mat. ${p.matricula} · ` : ""}
                  {p.cargo ?? "sem cargo"}
                </div>
                <ul className="mt-1 space-y-0.5 text-xs text-amber-700">
                  {alertas.map((a) => (
                    <li key={a}>• {ALERTA_LABEL[a]}</li>
                  ))}
                </ul>
              </button>
            ))}
            {items.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                Todos os cadastros conferidos.
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

// Suppress unused-import warnings by exporting used utilities.
export { Users, XCircle };

/* ---------------------------------------------------------------------- */
/* ProfissionalEdicaoModal — formulário completo de edição da linha       */
/* de folha do profissional (Dias, Faltas, HE, Justificativas, Status).   */
/* ---------------------------------------------------------------------- */
export type EdicaoCampo = {
  key: string;
  label: string;
  decimals?: number;
  min?: number;
  max?: number;
  group?: "oficial" | "sms";
};

/** Altera a situação funcional no CADASTRO do profissional (mesma fonte da
 * página Profissionais), refletindo na hora nas grades das folhas. */
function SituacaoProfissionalEditor({
  prof,
  canEdit,
  onSaved,
  onStateChange,
}: {
  onStateChange?: (state: { dirty: boolean; busy: boolean }) => void;
  prof: ProfConferencia;
  canEdit: boolean;
  onSaved: (situacao: string, inicio: string | null, fim: string | null) => void;
}) {
  const atual = derivarSituacao(prof);
  const [sit, setSit] = useState<string>(atual);
  const [ini, setIni] = useState<string>(prof.situacao_data_inicio ?? "");
  const [fim, setFim] = useState<string>(prof.situacao_data_fim ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setSit(derivarSituacao(prof));
    setIni(prof.situacao_data_inicio ?? "");
    setFim(prof.situacao_data_fim ?? "");
  }, [prof.id, prof.situacao_funcional, prof.situacao_data_inicio, prof.situacao_data_fim]);
  const periodo = situacaoExigePeriodo(sit);
  const mudou =
    sit !== atual ||
    (periodo && (ini !== (prof.situacao_data_inicio ?? "") || fim !== (prof.situacao_data_fim ?? ""))) ||
    (!periodo && (!!prof.situacao_data_inicio || !!prof.situacao_data_fim));
  useEffect(() => { onStateChange?.({ dirty: mudou, busy: saving }); }, [mudou, saving, onStateChange]);
  const field: CSSProperties = {
    color: "var(--foreground)", background: "var(--background)", border: "1px solid var(--border)",
    borderRadius: 6, padding: "6px 10px", fontSize: 13, width: "100%",
  };
  const lbl: CSSProperties = { color: "var(--muted-foreground)", fontSize: 11, fontWeight: 700, textTransform: "uppercase" };

  async function salvar() {
    if (periodo && (!ini || !fim)) {
      toast.error("Informe a data de início e a de fim/previsão de retorno.");
      return;
    }
    if (periodo && fim < ini) {
      toast.error("A data de fim não pode ser anterior à data de início.");
      return;
    }
    setSaving(true);
    const inicio = periodo ? ini : null;
    const termino = periodo ? fim : null;
    const { data, error } = await supabase
      .from("profissionais")
      .update({
        situacao_funcional: sit as any,
        // Mantém o "Status" do cadastro alinhado (mesmos valores nos dois enums).
        status: sit as any,
        situacao_data_inicio: inicio,
        situacao_data_fim: termino,
      })
      .eq("id", prof.id)
      .select("id");
    setSaving(false);
    if (error || !data?.length) {
      toast.error(error?.message ?? "Sem permissão para alterar a situação deste profissional.");
      return;
    }
    toast.success(`Situação atualizada para ${SITUACAO_LABEL[sit as SituacaoFuncional] ?? sit}.`);
    onSaved(sit, inicio, termino);
  }

  return (
    <section>
      <div style={lbl} className="mb-2">Situação do profissional (cadastro)</div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4 items-end">
        <div className="md:col-span-2">
          <select value={sit} disabled={!canEdit || saving} onChange={(e) => setSit(e.target.value)} style={field}>
            {SITUACAO_ORDER.map((s) => (
              <option key={s} value={s}>{SITUACAO_LABEL[s]}</option>
            ))}
          </select>
        </div>
        {periodo && (
          <>
            <div>
              <div style={lbl}>Início</div>
              <input type="date" value={ini} disabled={!canEdit || saving} onChange={(e) => setIni(e.target.value)} style={field} />
            </div>
            <div>
              <div style={lbl}>Fim / retorno</div>
              <input type="date" value={fim} min={ini || undefined} disabled={!canEdit || saving} onChange={(e) => setFim(e.target.value)} style={field} />
            </div>
          </>
        )}
      </div>
      {mudou && canEdit && (
        <div className="mt-2 flex items-center gap-2">
          <Button type="button" size="sm" onClick={salvar} disabled={saving}>
            {saving ? "Aplicando…" : "Aplicar situação"}
          </Button>
          <span className="text-[11px] text-slate-500">Atualiza o cadastro e a folha na hora.</span>
        </div>
      )}
    </section>
  );
}

export function ProfissionalEdicaoModal<L extends Record<string, any>>({
  prof,
  linha,
  open,
  onOpenChange,
  campos,
  canEdit = true,
  canEditStatus = canEdit,
  statusValue,
  onStatusChange,
  onChangeCampo,
  onSave,
  saving,
  anexosSlot,
  canEditSituacao,
  onSituacaoSalva,
  navigation,
  canViewProfile = false,
  onBeforeClose,
  historySlot,
}: {
  navigation?: ReviewNavigationProps;
  canViewProfile?: boolean;
  onBeforeClose?: () => Promise<boolean>;
  historySlot?: ReactNode;
  canEditSituacao?: boolean;
  onSituacaoSalva?: (situacao: string, inicio: string | null, fim: string | null) => void;
  prof: ProfConferencia | null;
  linha: L | undefined;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  campos: EdicaoCampo[];
  canEdit?: boolean;
  /** Permite bloquear mudanças de status sem bloquear os dados da folha. */
  canEditStatus?: boolean;
  statusValue?: string;
  onStatusChange?: (v: string) => void;
  onChangeCampo: (campo: string, valor: number | string) => void;
  onSave: () => void | Promise<void>;
  saving?: boolean;
  /** Área de anexos de comprovação, exibida ao lado da justificativa. */
  anexosSlot?: ReactNode;
}) {
  const [moving, setMoving] = useState(false);
  const [situacaoState, setSituacaoState] = useState({ dirty: false, busy: false });
  useEffect(() => { setSituacaoState({ dirty: false, busy: false }); }, [prof?.id]);
  const busy = !!saving || moving || situacaoState.busy;
  const confirmSituation = () => !situacaoState.dirty || window.confirm("Há alterações na situação funcional ainda não aplicadas. Continuar sem aplicar essas alterações ao cadastro?");
  const close = (value: boolean) => {
    if (busy) return;
    if (value) {
      onOpenChange(true);
      return;
    }
    if (!confirmSituation()) return;
    if (!onBeforeClose) {
      onOpenChange(false);
      return;
    }

    // Keep the editor mounted until the serial autosave queue is confirmed.
    setMoving(true);
    void onBeforeClose()
      .then((saved) => {
        if (saved) onOpenChange(false);
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Não foi possível confirmar o salvamento. O modal foi mantido aberto.");
      })
      .finally(() => setMoving(false));
  };
  if (!prof) return null;
  const situ = derivarSituacao(prof);
  const overrideSituacao = overrideSituacaoFolha(prof);
  const readOnlyStyle: CSSProperties = {
    color: "var(--foreground)",
    fontWeight: 500,
    background: "var(--muted)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 13,
  };
  const labelStyle: CSSProperties = {
    color: "var(--muted-foreground)",
    fontSize: 11,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          {navigation && navigation.position > 0 && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Servidor {String(navigation.position).padStart(2, "0")} — Profissional {navigation.position} de {navigation.total}
            </p>
          )}
          <DialogTitle style={{ color: "var(--foreground)", fontWeight: 700 }}>
            Editar folha — {prof.nome ?? "Profissional"}
          </DialogTitle>
          <DialogDescription>
            Os lançamentos acompanham o salvamento automático da folha. <strong>Salvar Alterações</strong> confirma a gravação antes de fechar.
          </DialogDescription>
        </DialogHeader>

        {navigation && <ReviewNavigation navigation={{ ...navigation, move: async direction => { if (confirmSituation()) await navigation.move(direction); } }}
          disabled={busy} nextLabel={canEdit ? "Salvar e próximo" : "Próximo"}
          itemLabel="Profissional" onBusyChange={setMoving} />}
        <div className="mt-2 space-y-4">
          {/* Dados pessoais / vínculo (somente leitura) */}
          <section>
            <div style={labelStyle} className="mb-2">
              Identificação
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {[
                ["Nome", prof.nome ?? "—"],
                ["CPF", prof.cpf ?? "—"],
                ["Matrícula", prof.matricula ?? "—"],
                ["Cargo", prof.cargo ?? "—"],
                ["Função", prof.funcao ?? "—"],
                ["Lotação", prof.setor ?? "—"],
              ].map(([lb, val]) => (
                <div key={lb as string}>
                  <div style={labelStyle}>{lb}</div>
                  <div style={readOnlyStyle}>{val as string}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <SituacaoBadge prof={prof} />
              <ElegibilidadePisoBadge prof={prof} />
              <span className="text-[11px] text-muted-foreground">Situação: {SITUACAO_LABEL[situ]}</span>
            </div>
            {canViewProfile && <div className="mt-3"><Button asChild size="sm" variant="outline"><Link to="/profissionais/$id" params={{ id: prof.id }}>Abrir histórico e documentos</Link></Button></div>}
          </section>

          {historySlot}

          {onSituacaoSalva && (
            <SituacaoProfissionalEditor
              prof={prof}
              canEdit={!!canEditSituacao && !busy}
              onSaved={onSituacaoSalva}
              onStateChange={setSituacaoState}
            />
          )}

          {/* Status da frequência */}
          {onStatusChange && (
            <section>
              <div style={labelStyle} className="mb-2">
                Status da Frequência
              </div>
              <select
                value={statusValue ?? "rascunho"}
                disabled={!canEdit || !canEditStatus || busy}
                onChange={(e) => { if (canEdit && canEditStatus) onStatusChange(e.target.value); }}
                style={{
                  color: "var(--foreground)",
                  fontWeight: 600,
                  background: "var(--background)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  padding: "8px 10px",
                  fontSize: 13,
                  width: "100%",
                  maxWidth: 320,
                }}
              >
                {statusValue && !["rascunho", "enviada", "aprovada", "rejeitada", "com_pendencias"].includes(statusValue) && (
                  <option value={statusValue}>{statusValue === "pendente" ? "Pendente" : statusValue}</option>
                )}
                <option value="rascunho">Rascunho</option>
                <option value="enviada">Enviada</option>
                <option value="aprovada">Aprovada</option>
                <option value="rejeitada">Rejeitada</option>
                <option value="com_pendencias">Com Pendências</option>
              </select>
            </section>
          )}

          {/* Campos da folha (aceitam número ou texto livre, como no grid) */}
          <section>
            <div style={labelStyle} className="mb-2">
              Dados da Folha
            </div>
            <div
              className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4"
              data-folha-fields
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;

                const current = event.target;
                if (!(current instanceof HTMLInputElement)) return;

                const container = event.currentTarget;
                const fields = Array.from(
                  container.querySelectorAll<HTMLInputElement>("input:not(:disabled)"),
                );
                const currentIndex = fields.indexOf(current);
                if (currentIndex < 0) return;

                const direction = event.shiftKey ? -1 : 1;
                const next = fields[currentIndex + direction];
                if (!next) return;

                event.preventDefault();
                next.focus();
                next.select();
              }}
            >
              {campos.map((c) => (
                <div key={c.key}>
                  <Label htmlFor={`edm-${c.key}`} style={labelStyle}>
                    {c.label}
                  </Label>
                  {overrideSituacao && (c.key === "dias_trabalhados" || c.key === "dias") ? (
                    <Input
                      id={`edm-${c.key}`}
                      type="text"
                      value={overrideSituacao}
                      readOnly
                      disabled
                      title={overrideSituacao}
                      style={{
                        color: "var(--muted-foreground)",
                        fontWeight: 600,
                        background: "var(--muted)",
                        border: "1px solid var(--border)",
                        borderRadius: 6,
                        fontSize: 12,
                        textAlign: "right",
                      }}
                    />
                  ) : (
                    <CampoFolhaInput
                      id={`edm-${c.key}`}
                      value={linha ? (linha as any)[c.key] : ""}
                      disabled={!canEdit || busy}
                      destaque={c.group === "sms"}
                      onChange={(v) => onChangeCampo(c.key, v)}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>


          {/* Justificativa / Observações + anexos de comprovação */}
          <div className={anexosSlot ? "grid gap-4 md:grid-cols-2" : undefined}>
            <section>
              <Label htmlFor="edm-obs" style={labelStyle}>
                Justificativa / Observações
              </Label>
              <Textarea
                id="edm-obs"
                rows={3}
                disabled={!canEdit || busy}
                value={String(linha?.observacoes ?? "")}
                onChange={(e) => onChangeCampo("observacoes", e.target.value)}
                style={{
                  color: "var(--foreground)",
                  background: "var(--background)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 13,
                }}
                placeholder="Descreva a justificativa da frequência ou observações relevantes…"
              />
            </section>
            {anexosSlot}
          </div>
        </div>

        <DialogFooter className="mt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => close(false)}
            disabled={busy}
          >
            Fechar
          </Button>
          <Button
            type="button"
            onClick={() => { if (!busy && confirmSituation()) void Promise.resolve(onSave()).catch(() => { /* The caller reports the saving error and keeps the dialog open. */ }); }}
            disabled={!canEdit || busy}
            style={{
              backgroundColor: "#10B981",
              color: "var(--background)",
              fontWeight: 700,
              borderRadius: 6,
            }}
          >
            {saving ? "Salvando…" : "Salvar Alterações"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -----------------------------------------------------------------------
 * CampoFolhaInput — aceita número OU texto livre (mesma regra do grid ERP).
 * Números são normalizados; qualquer outro texto é mantido como digitado e
 * propagado como string para o estado da linha.
 * ----------------------------------------------------------------------- */
function isNumericText(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  return /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+([.,]\d+)?$/.test(t);
}

function CampoFolhaInput({
  id,
  value,
  disabled,
  destaque,
  onChange,
}: {
  id: string;
  value: unknown;
  disabled?: boolean;
  destaque?: boolean;
  onChange: (v: number | string) => void;
}) {
  const externo = value === null || value === undefined ? "" : String(value);
  const [local, setLocal] = useState<string>(externo);
  const emitido = useRef<string>(externo);

  useEffect(() => {
    const s = value === null || value === undefined ? "" : String(value);
    if (s === emitido.current) return;
    emitido.current = s;
    setLocal(s);
  }, [value]);

  return (
    <Input
      id={id}
      type="text"
      inputMode="text"
      disabled={disabled}
      value={local}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const s = e.target.value;
        setLocal(s);
        emitido.current = s;
        onChange(s);
      }}
      onBlur={() => {
        // Sem normalização numérica forçada no Blur para evitar ".00"
      }}
      style={{
        color: "var(--foreground)",
        fontWeight: 600,
        background: destaque ? "color-mix(in oklab, var(--warning) 15%, var(--background))" : "var(--background)",
        border: "1px solid var(--border)",
        borderRadius: 6,
        fontSize: 13,
        textAlign: "right",
      }}
    />
  );
}
