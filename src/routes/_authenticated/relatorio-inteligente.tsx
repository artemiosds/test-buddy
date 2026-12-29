import { useFolhaFinanceiraParams } from "@/hooks/use-folha-financeira";
import { useFolhaCompetenciaAtiva } from "@/hooks/use-folha-competencia-ativa";
import { aplicarCascataSalarial } from "@/lib/relatorio-inteligente/salario-cascata";
/**
 * Gerador Corporativo de Relatórios Gerenciais.
 * Wizard: Conteúdo → Campos → Filtros → Ordenação → Prévia → Exportar.
 * NÃO altera regras de negócio, banco, APIs, permissões ou cálculos.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect } from "react";
import { cargoNoGrupo, type GrupoAssistencial } from "@/lib/cargo-categorias";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import {
  Sparkles,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Download,
  ArrowUpAZ,
  ArrowDownAZ,
  AlertTriangle,
  CheckCircle2,
  Layers,
  BarChart3,
  Plus,
  X,
  ChevronDown,
  ChevronUp,
  Zap,
  Filter,
  TrendingUp,
  Coins,
} from "lucide-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { PermissionGate } from "@/components/permission-gate";
import { RelatoriosTabs } from "@/components/relatorios-tabs";
import { toast } from "sonner";

import { useGerencial } from "@/hooks/use-gerencial";
import { useProfissionaisLista } from "@/hooks/use-profissionais-lista";
import {
  CATALOG,
  PRESETS,
  catalogoPermitido,
  defaultFields,
  findBlock,
  findBlockPermitido,
  sanitizarBlocks,
} from "@/lib/relatorio-inteligente/catalog";
import { podeDadosSalariais } from "@/lib/relatorios-permissoes";
import type {
  BlockConfig,
  ChartSpec,
  ChartTipo,
  Row,
  SortSpec,
} from "@/lib/relatorio-inteligente/tipos";
import { applySort, projectFields, fmtCell } from "@/lib/relatorio-inteligente/render";
import { statsFor, numericFields } from "@/lib/relatorio-inteligente/agregacoes";
import { agrupar, type GroupNode } from "@/lib/relatorio-inteligente/agrupamento";
import { BlockChart } from "@/components/relatorio-inteligente/block-chart";
import { ProjecaoFinanceiraPanel } from "@/components/relatorios/projecao-financeira-panel";
import {
  construirConsolidadosSalariais,
  BLOCO_SALARIAL_ID,
  type ConsolidadoTabela,
} from "@/lib/relatorio-inteligente/consolidados-salariais";

import {
  exportarPdfMulti,
  exportarExcelMulti,
  exportarCsvMulti,
  type BlocoExport,
} from "@/lib/relatorio-inteligente/export-multi";
import { parecerPorBloco, type ParecerBloco } from "@/lib/relatorio-inteligente/parecer";
import { calcularIndice, type IndiceAutomatico } from "@/lib/relatorio-inteligente/indice";
import { exportarWord } from "@/lib/relatorio-inteligente/export-word";
import { exportarPdfAbnt } from "@/lib/relatorio-inteligente/export-pdf-abnt";
import {
  listarModelos,
  salvarModelo,
  excluirModelo,
  toggleFavorito,
  exportarModeloJson,
  importarModeloJson,
  listarHistorico,
  registrarHistorico,
  limparHistorico,
  type ModeloSalvo,
  type EntradaHistorico,
} from "@/lib/relatorio-inteligente/modelos";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Star, StarOff, Save, FolderOpen, History, Trash2, Upload, FileDown } from "lucide-react";

import { z } from "zod";

export const Route = createFileRoute("/_authenticated/relatorio-inteligente")({ 
  
  component: RelatorioInteligenteWrapper,
  pendingComponent: () => (
    <div className="flex h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  ),
});

function RelatorioInteligenteWrapper() {
  return <RelatorioInteligentePage />;
}

type Formato = "pdf" | "pdf_abnt" | "excel" | "csv" | "word";
type TipoRelatorio = keyof typeof PRESETS;

/* ============================================================= */

export function RelatorioInteligentePage({ mode: modeProp, initialFilters: filtersProp }: { mode?: string, initialFilters?: any }) {
  const { data: user } = useCurrentUser();
  const isGlobal = !!user?.is_master; // Aqui tratamos como global se for Master

  // Lê os parâmetros de busca da rota ATIVA (qualquer uma), sem exigir vínculo
  // com a rota /relatorio-inteligente.
  const search: any = useSearch({ strict: false });
  const mode = modeProp || search?.mode;
  const initialFilters = useMemo(() => {
    return filtersProp || search?.filtrosAvancados;
  }, [filtersProp, search]);

  // Modo salarial (salarios/salarial_rapido) exige permissão de dado salarial;
  // os demais modos seguem com relatorio.visualizar.
  const isSalarialMode = mode === "salarios" || mode === "salarial_rapido";
  return (
    <PermissionGate
      {...(isSalarialMode
        ? { anyOf: ["piso.visualizar", "profissional.dados_salariais"] }
        : { permission: "relatorio.visualizar" })}
      fallback={
        <div className="p-6">
          <h1 className="text-xl font-semibold mb-2">Acesso negado</h1>
          <p className="text-muted-foreground">
            Você não tem permissão para visualizar este relatório.
          </p>
        </div>
      }
    >
      <div className="space-y-4 p-4">
        <PageHeader
          title={isGlobal ? "⭐ Gerador Corporativo de Relatórios Gerenciais (Secretaria)" : "⭐ Gerador Corporativo de Relatórios Gerenciais (Unidade)"}
          description={
            isGlobal
              ? "Monte o relatório exato que a gestão da secretaria precisa — dados 100% reais de toda a rede."
              : "Monte o relatório exato que a sua unidade precisa — dados 100% reais vinculados ao seu escopo."
          }
        />
        <RelatoriosTabs />
        <Wizard mode={mode} initialFilters={initialFilters} />
      </div>
    </PermissionGate>
  );
}

/* ============================================================= */

function Wizard({ mode, initialFilters }: { mode?: string, initialFilters?: any }) {
  const navigate = useNavigate();
  const isSalarialRapido = mode === "salarial_rapido";
  const isSalarios = mode === "salarios";
  const isSalarial = isSalarios || isSalarialRapido;
  // Bloco salarial e campos salariais/CPF só com permissão salarial, em
  // qualquer modo (inclusive o comum). Sem ela, o catálogo nem oferece o
  // bloco/campos e o hook nem busca CPF/salário no banco.
  const { has, isLoading: permLoading } = usePermissions();
  const { data: meWizard, isLoading: meLoading } = useCurrentUser();
  const podeSalarial = podeDadosSalariais({ isMaster: !!meWizard?.is_master, has });
  const permissoesResolvidas = !permLoading && !meLoading && !!meWizard;
  const catalogo = useMemo(() => catalogoPermitido(podeSalarial), [podeSalarial]);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(
    isSalarialRapido || isSalarios || mode === "preset" ? 6 : 1
  );
  const [tipo, setTipo] = useState<TipoRelatorio>(
    isSalarialRapido || isSalarios ? "rh" : "executivo"
  );

  const salarialBlocks: BlockConfig[] = useMemo(() => {
    return [
      {
        blockId: isSalarios ? "dados_salariais" : "cadastro_profissionais",
        fields: [
          "nome_completo",
          "matricula",
          "cargo",
          "unidade",
          "vinculo",
          "salario_base",
          "salario_bruto",
          "salario_liquido",
          "horas_extras",
          "he_50_valor",
          "he_100_valor",
          "adicional_noturno",
          "plantoes_valor",
          "sobreaviso_valor",
          "gratificacao_incentivo",
          "vencimento_liquido",
        ],
        sort: { fieldId: "nome_completo", dir: "asc" },
        groupBy: ["unidade", "cargo"],
        charts: isSalarios ? [
          { id: "bruto_unidade", tipo: "barra", xField: "unidade", yField: "salario_bruto", titulo: "Remuneração Bruta por Unidade" },
          { id: "vinculo_dist", tipo: "pizza", xField: "vinculo", yField: "nome_completo", titulo: "Distribuição por Vínculo" },
          { id: "massa_cargo", tipo: "barra", xField: "cargo", yField: "salario_bruto", titulo: "Cargos com Maior Massa Salarial", top: 10 }
        ] : [
          { id: "prof_unidade", tipo: "barra", xField: "unidade", yField: "nome_completo", titulo: "Profissionais por Unidade" },
          { id: "prof_vinculo", tipo: "pizza", xField: "vinculo", yField: "nome_completo", titulo: "Vínculos" }
        ]
      },
    ];
  }, [isSalarios]);

  const [blocks, setBlocks] = useState<BlockConfig[]>(() => {
    if (isSalarialRapido || isSalarios) return salarialBlocks;
    const p = PRESETS[tipo] || PRESETS.executivo;
    return p
      .map((id) => defaultBlockCfg(id, podeSalarial))
      .filter(Boolean) as BlockConfig[];
  });

  const [textFilter, setTextFilter] = useState("");
  const [filtrosAvancados, setFiltrosAvancados] = useState<{
    unidades: string[];
    cargos: string[];
    vinculos: string[];
    status: string[];
    faixaBase: { min: string; max: string };
    faixaBruto: { min: string; max: string };
    faixaLiquido: { min: string; max: string };
    grupoAssistencial?: GrupoAssistencial;
    esf?: "todos" | "sim" | "nao";
  }>({ 
    unidades: initialFilters?.unidades ?? [], 
    cargos: initialFilters?.cargos ?? [], 
    vinculos: initialFilters?.vinculos ?? [], 
    status: initialFilters?.status ?? [], 
    faixaBase: initialFilters?.faixaBase ?? { min: "", max: "" }, 
    faixaBruto: initialFilters?.faixaBruto ?? { min: "", max: "" }, 
    faixaLiquido: initialFilters?.faixaLiquido ?? { min: "", max: "" } 
  });

  // Efeito para sincronizar filtros iniciais vindos da URL
  useEffect(() => {
    if (initialFilters) {
      setFiltrosAvancados(prev => ({
        ...prev,
        ...initialFilters
      }));
    }
  }, [initialFilters]);

  // Ao resolver as permissões, revalida o estado: sem permissão salarial,
  // bloco/campos salariais e CPF saem da configuração e as faixas salariais
  // são limpas (ex.: preset montado antes da permissão chegar).
  useEffect(() => {
    if (!permissoesResolvidas || podeSalarial) return;
    setBlocks((prev) => {
      const { blocks: limpos, removidos } = sanitizarBlocks(prev, false);
      return removidos.length ? limpos : prev;
    });
    setFiltrosAvancados((prev) =>
      prev.faixaBase.min || prev.faixaBase.max ||
      prev.faixaBruto.min || prev.faixaBruto.max ||
      prev.faixaLiquido.min || prev.faixaLiquido.max
        ? {
            ...prev,
            faixaBase: { min: "", max: "" },
            faixaBruto: { min: "", max: "" },
            faixaLiquido: { min: "", max: "" },
          }
        : prev,
    );
  }, [permissoesResolvidas, podeSalarial]);

  // Efeito para sincronizar blocos salariais
  useEffect(() => {
    if (isSalarios || isSalarialRapido) {
      setBlocks(salarialBlocks);
    }
  }, [isSalarios, isSalarialRapido, salarialBlocks]);
  const [formato, setFormato] = useState<Formato>("pdf");
  const [gerando, setGerando] = useState(false);
  const [modeloAtualId, setModeloAtualId] = useState<string | null>(null);
  const [modeloAtualNome, setModeloAtualNome] = useState<string>("");

  function escolherTipo(t: TipoRelatorio) {
    setTipo(t);
    setBlocks(
      PRESETS[t]
        .map((id) => defaultBlockCfg(id, podeSalarial))
        .filter(Boolean) as BlockConfig[],
    );
  }
  function toggleBloco(id: string) {
    setBlocks((prev) =>
      prev.some((b) => b.blockId === id)
        ? prev.filter((b) => b.blockId !== id)
        : [...prev, defaultBlockCfg(id, podeSalarial) ?? { blockId: id, fields: [], sort: null }],
    );
  }
  function updateBlock(id: string, patch: Partial<BlockConfig>) {
    setBlocks((prev) => prev.map((b) => (b.blockId === id ? { ...b, ...patch } : b)));
  }

  function carregarModelo(m: ModeloSalvo) {
    // Modelo salvo/importado é revalidado contra a permissão atual: sem
    // permissão salarial, bloco/campos salariais e CPF não voltam à tela.
    const { blocks: blocosPermitidos, removidos } = sanitizarBlocks(
      m.blocks,
      podeSalarial,
    );
    setTipo(m.tipo as TipoRelatorio);
    setBlocks(blocosPermitidos);
    setTextFilter(m.textFilter ?? "");
    setFormato((m.formato as Formato) ?? "pdf");

    // Suporte a filtros salvos (se houver no JSON); faixa salarial só com
    // permissão salarial.
    if (m.filtrosAvancados) {
      const filtros = { ...(m.filtrosAvancados as any) };
      if (!podeSalarial) {
        filtros.faixaBase = { min: "", max: "" };
        filtros.faixaBruto = { min: "", max: "" };
        filtros.faixaLiquido = { min: "", max: "" };
      }
      setFiltrosAvancados(filtros);
    }

    setModeloAtualId(m.id);
    setModeloAtualNome(m.nome);
    if (removidos.length) {
      toast.warning(
        `Modelo "${m.nome}" carregado sem ${removidos.length} item(ns) que ` +
          `exigem permissão de dados salariais: ${removidos.join("; ")}.`,
      );
    } else {
      toast.success(`Modelo "${m.nome}" carregado.`);
    }
  }

  return (
    <div className="space-y-4">
      <ModelosBar
        current={{ tipo, blocks, textFilter, formato, id: modeloAtualId, nome: modeloAtualNome, filtrosAvancados }}
        onLoad={carregarModelo}
        onSaved={(m) => {
          setModeloAtualId(m.id);
          setModeloAtualNome(m.nome);
        }}
        podeSalarial={podeSalarial}
      />
      {isSalarial && <ProjecaoFinanceiraPanel />}
      {isSalarial && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
          <span className="text-sm font-medium text-muted-foreground">Grupo profissional:</span>
          {([
            ["todos", "Todos"],
            ["medicos", "Só Médicos"],
            ["enfermagem", "Só Enfermagem"],
            ["assistencia", "Médicos + Enfermagem"],
          ] as Array<[GrupoAssistencial, string]>).map(([v, label]) => {
            const ativo = (filtrosAvancados.grupoAssistencial ?? "todos") === v;
            return (
              <Button
                key={v}
                type="button"
                size="sm"
                variant={ativo ? "default" : "outline"}
                onClick={() => setFiltrosAvancados((p) => ({ ...p, grupoAssistencial: v }))}
              >
                {label}
              </Button>
            );
          })}
          <span className="ml-2 text-sm font-medium text-muted-foreground">Atuação ESF:</span>
          {([["todos", "Todos"], ["sim", "Só ESF"], ["nao", "Sem ESF"]] as const).map(([v, label]) => (
            <Button
              key={v}
              type="button"
              size="sm"
              variant={(filtrosAvancados.esf ?? "todos") === v ? "default" : "outline"}
              onClick={() => setFiltrosAvancados((p) => ({ ...p, esf: v }))}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <Stepper step={step} />
      <div className="rounded-lg border bg-card p-4">
        {step === 1 && (
          <StepConteudo tipo={tipo} setTipo={escolherTipo} blocks={blocks} toggle={toggleBloco} catalogo={catalogo} podeSalarial={podeSalarial} />
        )}
        {step === 2 && <StepCampos blocks={blocks} update={updateBlock} podeSalarial={podeSalarial} />}
        {step === 3 && (
          <StepFiltros 
            textFilter={textFilter} 
            setTextFilter={setTextFilter}
            filtrosAvancados={filtrosAvancados}
            setFiltrosAvancados={setFiltrosAvancados}
            podeSalarial={podeSalarial}
          />
        )}
        {step === 4 && <StepOrdenacao blocks={blocks} update={updateBlock} />}
        {step === 5 && <StepGruposGraficos blocks={blocks} update={updateBlock} />}
        {step === 6 && <StepPrevia blocks={blocks} textFilter={textFilter} filtrosAvancados={filtrosAvancados} isSalarial={isSalarial} mode={mode} />}
        {step === 7 && (
          <StepExportar
            tipo={tipo}
            blocks={blocks}
            textFilter={textFilter}
            filtrosAvancados={filtrosAvancados}
            formato={formato}
            setFormato={setFormato}
            gerando={gerando}
            setGerando={setGerando}
            nomeAtual={modeloAtualNome}
            isSalarial={isSalarial}
            mode={mode}
          />
        )}
      </div>
      <div className="flex justify-between">
        <Button
          variant="outline"
          disabled={step === 1}
          onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7) : s))}
        >
          <ChevronLeft className="mr-1 h-4 w-4" /> Voltar
        </Button>
        {step < 7 ? (
          <Button
            disabled={step === 1 && blocks.length === 0}
            onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7)}
          >
            Avançar <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function defaultBlockCfg(id: string, podeSalarial: boolean): BlockConfig | null {
  const b = findBlockPermitido(id, podeSalarial);
  if (!b) return null;
  return { blockId: id, fields: defaultFields(b), sort: null };
}

function Stepper({ step }: { step: number }) {
  const rotulos = [
    "Conteúdo",
    "Campos",
    "Filtros",
    "Ordenação",
    "Grupos & Gráficos",
    "Prévia",
    "Exportar",
  ];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {rotulos.map((r, i) => {
        const n = i + 1;
        const active = n === step;
        const done = n < step;
        return (
          <li
            key={r}
            className={
              "flex items-center gap-2 rounded-full border px-3 py-1 " +
              (active
                ? "border-primary bg-primary/10 font-semibold text-primary"
                : done
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                  : "text-muted-foreground")
            }
          >
            {done ? <Check className="h-3 w-3" /> : <span className="tabular-nums">{n}</span>}
            {r}
          </li>
        );
      })}
    </ol>
  );
}

/* ============ Etapa 1 · Conteúdo ============ */

function StepConteudo({
  tipo,
  setTipo,
  blocks,
  toggle,
  catalogo,
  podeSalarial,
}: {
  tipo: TipoRelatorio;
  setTipo: (t: TipoRelatorio) => void;
  blocks: BlockConfig[];
  toggle: (id: string) => void;
  catalogo: typeof CATALOG;
  podeSalarial: boolean;
}) {
  const selecionados = new Set(blocks.map((b) => b.blockId));
  const grupos = useMemo(() => {
    const m = new Map<string, typeof CATALOG>();
    for (const b of catalogo) {
      const arr = m.get(b.categoria) ?? [];
      arr.push(b);
      m.set(b.categoria, arr);
    }
    return Array.from(m.entries());
  }, [catalogo]);

  const tipos: { value: TipoRelatorio; label: string }[] = [
    { value: "executivo", label: "Executivo" },
    { value: "tecnico", label: "Técnico" },
    { value: "administrativo", label: "Administrativo" },
    { value: "rh", label: "RH" },
    { value: "auditoria", label: "Auditoria" },
    { value: "personalizado", label: "Personalizado" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase text-muted-foreground">
          Etapa 1 · Conteúdo ·{" "}
          <span className="rounded bg-muted px-2 py-0.5 text-[10px]">
            {blocks.length} bloco(s) selecionado(s)
          </span>
        </h2>
        <div className="mb-3 flex flex-wrap gap-2">
          {tipos.map((t) => (
            <button
              key={t.value}
              onClick={() => setTipo(t.value)}
              className={
                "rounded-full border px-3 py-1 text-xs " +
                (tipo === t.value
                  ? "border-primary bg-primary/10 font-semibold text-primary"
                  : "hover:bg-muted")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {!podeSalarial && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Bloco de dados salariais e campos de salário/CPF exigem permissão de
          dados salariais e não aparecem para o seu usuário.
        </p>
      )}
      {grupos.map(([grupo, itens]) => (
        <div key={grupo}>
          <div className="mb-1 text-xs font-semibold text-muted-foreground">{grupo}</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {itens.map((b) => (
              <label
                key={b.id}
                className={
                  "flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm hover:bg-muted/50 " +
                  (selecionados.has(b.id) ? "border-primary bg-primary/5" : "")
                }
              >
                <Checkbox checked={selecionados.has(b.id)} onCheckedChange={() => toggle(b.id)} />
                <div>
                  <div className="font-medium">{b.label}</div>
                  {b.descricao && (
                    <div className="text-[10px] text-muted-foreground">{b.descricao}</div>
                  )}
                </div>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ============ Etapa 2 · Campos ============ */

function StepCampos({
  blocks,
  update,
  podeSalarial,
}: {
  blocks: BlockConfig[];
  update: (id: string, patch: Partial<BlockConfig>) => void;
  podeSalarial: boolean;
}) {
  if (!blocks.length)
    return (
      <EmptyState
        title="Nenhum bloco selecionado"
        description="Volte à Etapa 1 e escolha ao menos um bloco."
      />
    );
  return (
    <div className="space-y-4">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">
        Etapa 2 · Campos exibidos por bloco
      </h2>
      {blocks.map((cfg) => {
        const b = findBlockPermitido(cfg.blockId, podeSalarial);
        if (!b) return null;
        const selecionados = new Set(cfg.fields);
        return (
          <div key={cfg.blockId} className="rounded-md border p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-semibold">{b.label}</div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => update(cfg.blockId, { fields: b.fields.map((f) => f.id) })}
                >
                  Todos
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => update(cfg.blockId, { fields: defaultFields(b) })}
                >
                  Padrão
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => update(cfg.blockId, { fields: [] })}
                >
                  Nenhum
                </Button>
              </div>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {b.fields.map((f) => (
                <label
                  key={f.id}
                  className="flex cursor-pointer items-center gap-2 rounded border px-2 py-1 text-xs hover:bg-muted/50"
                >
                  <Checkbox
                    checked={selecionados.has(f.id)}
                    onCheckedChange={(c) => {
                      const next = new Set(selecionados);
                      if (c) next.add(f.id);
                      else next.delete(f.id);
                      update(cfg.blockId, {
                        fields: b.fields.map((x) => x.id).filter((id) => next.has(id)),
                      });
                    }}
                  />
                  {f.label}
                  {f.tipo === "number" && (
                    <span className="ml-auto text-[9px] text-muted-foreground">num</span>
                  )}
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ============ Etapa 3 · Filtros ============ */

import { MultiSelect } from "@/components/shared/MultiSelect";
import { useUnidadesLookup, useCargosLookup, useVinculosLookup } from "@/hooks/use-lookups";

function StepFiltros({
  textFilter,
  setTextFilter,
  filtrosAvancados,
  setFiltrosAvancados,
  podeSalarial,
}: {
  textFilter: string;
  setTextFilter: (v: string) => void;
  filtrosAvancados: { 
    unidades: string[]; 
    cargos: string[]; 
    vinculos: string[]; 
    status: string[];
    faixaBase: { min: string; max: string };
    faixaBruto: { min: string; max: string };
    faixaLiquido: { min: string; max: string };
  };
  setFiltrosAvancados: (v: any) => void;
  podeSalarial: boolean;
}) {
  const unidades = useUnidadesLookup();
  const cargos = useCargosLookup();
  const vinculos = useVinculosLookup();

  return (
    <div className="space-y-6">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">Etapa 3 · Filtros</h2>
      
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Busca textual rápida
          </Label>
          <Input
            placeholder={podeSalarial ? "Filtra por Nome, CPF, Matrícula..." : "Filtra por Nome, Matrícula..."}
            value={textFilter}
            onChange={(e) => setTextFilter(e.target.value)}
          />
          <p className="text-[10px] text-muted-foreground">
            Filtra linhas cujo texto contenha o termo digitado em qualquer campo.
          </p>
        </div>

        <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
          <Label className="flex items-center gap-2 text-xs font-bold uppercase text-muted-foreground">
            <Filter className="h-3 w-3" /> Filtros por Estrutura
          </Label>
          
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label className="text-[11px]">Unidades</Label>
              <MultiSelect
                placeholder="Todas as unidades"
                options={(unidades.data ?? []).map(u => ({ value: u.nome, label: u.nome }))}
                value={filtrosAvancados.unidades}
                onChange={(v) => setFiltrosAvancados((prev: any) => ({ ...prev, unidades: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px]">Cargos</Label>
              <MultiSelect
                placeholder="Todos os cargos"
                options={(cargos.data ?? []).map(c => ({ value: c.nome, label: c.nome }))}
                value={filtrosAvancados.cargos}
                onChange={(v) => setFiltrosAvancados((prev: any) => ({ ...prev, cargos: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px]">Vínculos</Label>
              <MultiSelect
                placeholder="Todos os vínculos"
                options={(vinculos.data ?? []).map(v => ({ value: v.nome, label: v.nome }))}
                value={filtrosAvancados.vinculos}
                onChange={(v) => setFiltrosAvancados((prev: any) => ({ ...prev, vinculos: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px]">Situação (Status)</Label>
              <MultiSelect
                placeholder="Todas as situações"
                options={[
                  { value: "Ativo", label: "Ativo" },
                  { value: "Afastado", label: "Afastado" },
                  { value: "Férias", label: "Férias" },
                  { value: "Licença", label: "Licença" },
                  { value: "Desligado", label: "Desligado" },
                  { value: "Falecido", label: "Falecido" },
                  { value: "Aposentado", label: "Aposentado" },
                  { value: "Cedido", label: "Cedido" },
                  { value: "Inativo", label: "Inativo" },
                ]}
                value={filtrosAvancados.status}
                onChange={(v) => setFiltrosAvancados((prev: any) => ({ ...prev, status: v }))}
              />
            </div>

            {podeSalarial && (
            <div className="mt-2 space-y-2 border-t pt-2">
              <Label className="text-[10px] font-bold uppercase text-muted-foreground">Faixas Salariais (R$)</Label>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[9px]">Salário Base (Mín/Máx)</Label>
                  <div className="flex gap-1">
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Mín" 
                      value={filtrosAvancados.faixaBase.min} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaBase: { ...prev.faixaBase, min: e.target.value } }))}
                    />
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Máx" 
                      value={filtrosAvancados.faixaBase.max} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaBase: { ...prev.faixaBase, max: e.target.value } }))}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[9px]">Salário Bruto (Mín/Máx)</Label>
                  <div className="flex gap-1">
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Mín" 
                      value={filtrosAvancados.faixaBruto.min} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaBruto: { ...prev.faixaBruto, min: e.target.value } }))}
                    />
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Máx" 
                      value={filtrosAvancados.faixaBruto.max} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaBruto: { ...prev.faixaBruto, max: e.target.value } }))}
                    />
                  </div>
                </div>
              </div>
                <div className="space-y-1 col-span-2">
                  <Label className="text-[9px]">Salário Líquido (Mín/Máx)</Label>
                  <div className="flex gap-1">
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Mín" 
                      value={filtrosAvancados.faixaLiquido.min} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaLiquido: { ...prev.faixaLiquido, min: e.target.value } }))}
                    />
                    <Input 
                      className="h-7 text-[10px]" 
                      placeholder="Máx" 
                      value={filtrosAvancados.faixaLiquido.max} 
                      onChange={e => setFiltrosAvancados((prev: any) => ({ ...prev, faixaLiquido: { ...prev.faixaLiquido, max: e.target.value } }))}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============ Etapa 4 · Ordenação ============ */

function StepOrdenacao({
  blocks,
  update,
}: {
  blocks: BlockConfig[];
  update: (id: string, patch: Partial<BlockConfig>) => void;
}) {
  if (!blocks.length)
    return <EmptyState title="Nenhum bloco selecionado" description="Volte à Etapa 1." />;
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">Etapa 4 · Ordenação</h2>
      {blocks.map((cfg) => {
        const b = findBlock(cfg.blockId);
        if (!b) return null;
        const s: SortSpec = cfg.sort;
        return (
          <div
            key={cfg.blockId}
            className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm"
          >
            <span className="min-w-[220px] font-medium">{b.label}</span>
            <Select
              value={s?.fieldId ?? "__none__"}
              onValueChange={(v) =>
                update(cfg.blockId, {
                  sort: v === "__none__" ? null : { fieldId: v, dir: s?.dir ?? "desc" },
                })
              }
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Sem ordenação" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sem ordenação</SelectItem>
                {cfg.fields.map((id) => {
                  const f = b.fields.find((x) => x.id === id);
                  return f ? (
                    <SelectItem key={id} value={id}>
                      {f.label}
                    </SelectItem>
                  ) : null;
                })}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              disabled={!s}
              onClick={() =>
                s && update(cfg.blockId, { sort: { ...s, dir: s.dir === "asc" ? "desc" : "asc" } })
              }
            >
              {s?.dir === "asc" ? (
                <>
                  <ArrowUpAZ className="mr-1 h-3.5 w-3.5" /> Crescente
                </>
              ) : (
                <>
                  <ArrowDownAZ className="mr-1 h-3.5 w-3.5" /> Decrescente
                </>
              )}
            </Button>
          </div>
        );
      })}
    </div>
  );
}

/* ============ Etapa 6 · Prévia ============ */

function useBuiltBlocks(
  blocks: BlockConfig[], 
  textFilter: string,
  filtrosAvancados?: { 
    unidades: string[]; 
    cargos: string[]; 
    vinculos: string[]; 
    status: string[];
    faixaBase: { min: string; max: string };
    faixaBruto: { min: string; max: string };
    faixaLiquido: { min: string; max: string };
    grupoAssistencial?: GrupoAssistencial;
    esf?: "todos" | "sim" | "nao";
  },
  isSalarial?: boolean
) {
  const ger = useGerencial();
  const prof = useProfissionaisLista();
  const finParams = useFolhaFinanceiraParams();
  // Defesa em profundidade: mesmo que a configuração traga bloco/campos
  // salariais (modelo antigo, estado anterior à permissão), sem permissão
  // salarial eles não são montados, exibidos nem exportados. O hook também
  // não busca CPF/salário nesse caso.
  const { has: hasBuilt } = usePermissions();
  const { data: meBuilt } = useCurrentUser();
  const podeSalarialBuilt = podeDadosSalariais({
    isMaster: !!meBuilt?.is_master,
    has: hasBuilt,
  });
  const blocksPermitidos = useMemo(
    () => sanitizarBlocks(blocks, podeSalarialBuilt).blocks,
    [blocks, podeSalarialBuilt],
  );
  const folhaAtiva = useFolhaCompetenciaAtiva(
    podeSalarialBuilt && blocksPermitidos.some((b) => b.blockId === "dados_salariais"),
  );
  const built = useMemo(() => {
    if (!ger.data || !prof.data) return [];

    // Memoize the mapping to avoid repeated lookups if somehow this rerenders
    const profData = prof.data.rows as unknown as Array<
      Record<string, string | number | null>
    >;
    const gerData = ger.data;

    return blocksPermitidos
      .map((cfg) => {
        const b = findBlock(cfg.blockId);
        if (!b) return null;
        let rows: Row[] = [];
        try {
          rows = b.build({
            aggregate: gerData,
            profissionais:
              cfg.blockId === "dados_salariais" && podeSalarialBuilt
                ? aplicarCascataSalarial(profData, finParams.data, folhaAtiva.data)
                : profData,
          });
        } catch (e) {
          console.error(`Erro ao buildar bloco ${cfg.blockId}:`, e);
          rows = [];
        }
        if (textFilter.trim()) {
          const q = textFilter.toLowerCase();
          rows = rows.filter((r) =>
            Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q)),
          );
        }

        if (filtrosAvancados) {
          if (filtrosAvancados.unidades.length > 0) {
            rows = rows.filter(r => r.unidade && filtrosAvancados.unidades.includes(String(r.unidade)));
          }
          if (filtrosAvancados.cargos.length > 0) {
            rows = rows.filter(r => r.cargo && filtrosAvancados.cargos.includes(String(r.cargo)));
          }
          const esfF = filtrosAvancados.esf ?? "todos";
          if (esfF !== "todos") {
            const alvo = esfF === "sim" ? "SIM" : "NÃO";
            rows = rows.filter(r => !("atuacao_esf" in r) || r.atuacao_esf === alvo);
          }
          const grupoAss = filtrosAvancados.grupoAssistencial ?? "todos";
          if (grupoAss !== "todos") {
            rows = rows.filter(r => !("cargo" in r) || cargoNoGrupo(r.cargo as string, grupoAss));
          }
          if (filtrosAvancados.vinculos.length > 0) {
            rows = rows.filter(r => r.vinculo && filtrosAvancados.vinculos.includes(String(r.vinculo)));
          }
          if (filtrosAvancados.status.length > 0) {
            rows = rows.filter(r => r.status && filtrosAvancados.status.includes(String(r.status)));
          }
          
          // Filtros de faixa salarial
          const parseMoney = (s: string) => {
            if (!s) return null;
            // Remove R$, pontos de milhar e troca vírgula por ponto
            const clean = s.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
            return parseFloat(clean);
          };

          const filterRange = (val: any, range: { min: string; max: string }) => {
            if (!range.min && !range.max) return true;
            const numVal = typeof val === "number" ? val : (parseMoney(String(val || "0")) || 0);
            const min = range.min ? (parseMoney(range.min) ?? -Infinity) : -Infinity;
            const max = range.max ? (parseMoney(range.max) ?? Infinity) : Infinity;
            return numVal >= min && numVal <= max;
          };

          if (podeSalarialBuilt && (filtrosAvancados.faixaBase.min || filtrosAvancados.faixaBase.max)) {
            rows = rows.filter(r => filterRange(r.salario_base || r.valor_piso, filtrosAvancados.faixaBase));
          }
          if (podeSalarialBuilt && (filtrosAvancados.faixaBruto.min || filtrosAvancados.faixaBruto.max)) {
            rows = rows.filter(r => filterRange(r.salario_bruto || r.valor_bruto || r.remuneracao_bruta, filtrosAvancados.faixaBruto));
          }
          if (podeSalarialBuilt && (filtrosAvancados.faixaLiquido.min || filtrosAvancados.faixaLiquido.max)) {
            rows = rows.filter(r => filterRange(r.salario_liquido || r.valor_liquido || r.remuneracao_liquida, filtrosAvancados.faixaLiquido));
          }
        }
        rows = applySort(rows, cfg.sort);
        
        // Se estiver em modo salarial, garante que a ordenação padrão seja pelo nome se nada estiver definido
        if (isSalarial && !cfg.sort) {
          rows = applySort(rows, { fieldId: "nome_completo", dir: "asc" });
        }
        
        const projected = projectFields(rows, cfg.fields);
        const numFieldsIds = cfg.fields.filter(
          (id) => b.fields.find((f) => f.id === id)?.tipo === "number",
        );
        let grupos = null;
        try {
          grupos = cfg.groupBy?.length ? agrupar(projected, cfg.groupBy, numFieldsIds) : null;
        } catch (e) {
          console.error(`Erro ao agrupar bloco ${cfg.blockId}:`, e);
        }
        return { cfg, block: b, rows: projected, rawRows: rows, grupos };
      })
      .filter(Boolean) as Array<{
      cfg: BlockConfig;
      block: NonNullable<ReturnType<typeof findBlock>>;
      rows: Row[];
      rawRows: Row[];
      grupos: GroupNode[] | null;
    }>;
  }, [ger.data, prof.data, finParams.data, folhaAtiva.data, blocksPermitidos, textFilter, filtrosAvancados, isSalarial, podeSalarialBuilt]);
  return {
    built,
    loading: ger.isLoading || prof.isLoading,
    error: ger.error,
    truncadoProfissionais: !!prof.data?.truncado,
    limiteProfissionais: prof.data?.limite ?? 5000,
  };
}

function StepPrevia({ 
  blocks, 
  textFilter,
  filtrosAvancados,
  isSalarial,
  mode
}: { 
  blocks: BlockConfig[]; 
  textFilter: string;
  filtrosAvancados: { 
    unidades: string[]; 
    cargos: string[]; 
    vinculos: string[]; 
    status: string[];
    faixaBase: { min: string; max: string };
    faixaBruto: { min: string; max: string };
    faixaLiquido: { min: string; max: string };
  };
  isSalarial?: boolean;
  mode?: string;
}) {
  const { built, loading, error, truncadoProfissionais, limiteProfissionais } =
    useBuiltBlocks(blocks, textFilter, filtrosAvancados, isSalarial || mode === "salarial_rapido");
  const ger = useGerencial();
  const indice: IndiceAutomatico | null = useMemo(() => {
    if (!ger.data || !built.length) return null;
    return calcularIndice({
      aggregate: ger.data,
      blocos: built.map((b) => ({ block: b.block, rows: b.rawRows, fields: b.cfg.fields })),
    });
  }, [ger.data, built]);
  const pareceres: ParecerBloco[] = useMemo(
    () => built.map((b) => {
      try {
        return parecerPorBloco(b.block, b.rawRows, b.cfg.fields);
      } catch (e) {
        console.error(`Erro ao gerar parecer para bloco ${b.block.id}:`, e);
        return { 
          blockId: b.block.id, 
          titulo: b.block.label,
          frases: [], 
          destaques: [] 
        };
      }
    }),
    [built],
  );
  const consolidados = useMemo(() => {
    const salarial = built.find((b) => b.block.id === BLOCO_SALARIAL_ID);
    if (!salarial) return [];
    try {
      return construirConsolidadosSalariais(salarial.rawRows);
    } catch (e) {
      console.error("Erro ao construir consolidados salariais:", e);
      return [];
    }
  }, [built]);
  const [resumido, setResumido] = useState(false);

  if (loading)
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados…
      </div>
    );
  if (error)
    return (
      <EmptyState title="Falha ao carregar" description={String((error as Error)?.message ?? "")} />
    );
  if (!built.length)
    return <EmptyState title="Nada para exibir" description="Selecione blocos na Etapa 1." />;



  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase text-muted-foreground">Etapa 6 · Prévia</h2>
        <div className="flex items-center gap-2">
          <Label htmlFor="resumido-toggle" className="text-xs cursor-pointer flex items-center gap-1">
            <TrendingUp className="h-3 w-3" /> Visão Resumida (Totais)
          </Label>
          <Checkbox 
            id="resumido-toggle" 
            checked={resumido} 
            onCheckedChange={(v) => setResumido(!!v)}
          />
        </div>
      </div>
      {truncadoProfissionais && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          A lista de profissionais atingiu o limite de{" "}
          {limiteProfissionais.toLocaleString("pt-BR")} registros e foi cortada:
          há mais profissionais fora deste relatório. Refine os filtros ou o
          escopo de unidades para não trabalhar com a base incompleta.
        </p>
      )}
      {indice && <IndiceCard indice={indice} />}
      {consolidados.length > 0 && <ConsolidadosPreview tabelas={consolidados} />}

      {built.map(({ cfg, block, rows, rawRows, grupos }) => (
        <div key={cfg.blockId} className="rounded-md border">
          <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-2">
            <div className="text-sm font-semibold">{block.label}</div>
            <div className="text-[11px] text-muted-foreground">
              {rows.length.toLocaleString("pt-BR")} linha(s)
              {cfg.sort &&
                ` · ordenado por ${block.fields.find((f) => f.id === cfg.sort!.fieldId)?.label} ${cfg.sort.dir}`}
              {cfg.groupBy?.length
                ? ` · agrupado por ${cfg.groupBy.map((g) => block.fields.find((f) => f.id === g)?.label ?? g).join(" › ")}`
                : ""}
            </div>
          </div>
          {resumido ? (
            <div className="p-3 text-sm italic text-muted-foreground">
              Visão resumida ativa. Os totais de grupo e indicadores estão calculados abaixo.
            </div>
          ) : grupos && grupos.length ? (
            <GroupedPreview block={block} cfg={cfg} grupos={grupos} />
          ) : (
            <>
              <BlockTable block={block} cfg={cfg} rows={rows.slice(0, 100)} />
              {rows.length > 100 && (
                <div className="border-t bg-muted/20 px-3 py-1 text-[11px] text-muted-foreground">
                  Prévia limitada a 100 linhas · a exportação inclui todas as{" "}
                  {rows.length.toLocaleString("pt-BR")}.
                </div>
              )}
            </>
          )}
          <StatsBar rows={rawRows} fields={cfg.fields} block={block} />
          <ParecerCard parecer={pareceres.find((p) => p.blockId === block.id)} />
          {cfg.charts?.length ? (
            <div className="grid gap-3 border-t bg-muted/10 p-3 sm:grid-cols-2">
              {cfg.charts.filter(c => c.xField && c.yField).map((c) => (
                <div key={c.id} className="rounded border bg-card p-2">
                  <div className="mb-1 text-xs font-semibold">
                    {c.titulo ??
                      `${labelChart(c.tipo)}: ${labelField(block, c.yField)} por ${labelField(block, c.xField)}`}
                  </div>
                  <BlockChart spec={c} rows={rawRows} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function ConsolidadosPreview({ tabelas }: { tabelas: ConsolidadoTabela[] }) {
  return (
    <div className="space-y-4">
      <div className="rounded-md border-l-4 border-primary bg-primary/5 px-3 py-2 text-xs">
        <span className="font-semibold uppercase text-primary">Consolidação financeira</span>{" "}
        — sínteses por unidade, setor, cargo e vínculo, calculadas sobre o mesmo recorte de
        filtros da listagem analítica.
      </div>
      {tabelas.map((t) => (
        <div key={t.titulo} className="rounded-md border">
          <div className="border-b bg-muted/30 px-3 py-2">
            <div className="text-sm font-semibold">{t.titulo}</div>
            {t.descricao && (
              <div className="text-[11px] text-muted-foreground">{t.descricao}</div>
            )}
          </div>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted/50">
                <tr>
                  {t.colunas.map((c, i) => (
                    <th
                      key={c.key}
                      className={
                        "whitespace-nowrap px-2 py-1.5 font-semibold " +
                        (i === 0 ? "text-left" : "text-right")
                      }
                    >
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.linhas.map((r, ri) => {
                  const isTotal = t.totaisIdx.includes(ri);
                  return (
                    <tr
                      key={ri}
                      className={
                        isTotal
                          ? "border-t-2 border-primary/50 bg-primary/10 font-semibold"
                          : "border-t hover:bg-muted/20"
                      }
                    >
                      {t.colunas.map((c, i) => (
                        <td
                          key={c.key}
                          className={
                            "px-2 py-1 " +
                            (i === 0 ? "text-left" : "text-right tabular-nums")
                          }
                        >
                          {fmtCell(r[c.key], c.key)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function IndiceCard({ indice }: { indice: IndiceAutomatico }) {

  const cor =
    indice.nivel === "excelente"
      ? "text-emerald-700 border-emerald-300 bg-emerald-50"
      : indice.nivel === "bom"
        ? "text-primary border-primary/40 bg-primary/5"
        : indice.nivel === "regular"
          ? "text-amber-700 border-amber-300 bg-amber-50"
          : "text-red-700 border-red-300 bg-red-50";
  return (
    <div className={"rounded-lg border-2 p-4 " + cor}>
      <div className="flex flex-wrap items-center gap-4">
        <div>
          <div className="text-xs font-semibold uppercase opacity-80">
            Índice Automático da Gestão
          </div>
          <div className="flex items-end gap-2">
            <span className="text-4xl font-bold tabular-nums">{indice.score}</span>
            <span className="mb-1 text-sm opacity-70">/ 100 · {indice.nivel}</span>
          </div>
        </div>
        <div className="ml-auto grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {indice.componentes.map((c) => (
            <div key={c.rotulo} className="rounded border bg-card/60 px-2 py-1">
              <div className="text-[10px] uppercase opacity-70">
                {c.rotulo} <span className="opacity-60">({c.peso}%)</span>
              </div>
              <div className="font-semibold tabular-nums">{c.valor}</div>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-sm">{indice.interpretacao}</p>
    </div>
  );
}

function ParecerCard({ parecer }: { parecer?: ParecerBloco }) {
  if (!parecer || !parecer.frases.length) return null;
  return (
    <div className="border-t bg-primary/5 p-3 text-xs">
      <div className="mb-1 flex items-center gap-1 font-semibold uppercase text-primary">
        <Sparkles className="h-3 w-3" /> Parecer técnico automático
      </div>
      <ul className="space-y-0.5">
        {parecer.frases.map((f, i) => (
          <li
            key={i}
            dangerouslySetInnerHTML={{ __html: "• " + f.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>") }}
          />
        ))}
      </ul>
      {parecer.destaques.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {parecer.destaques.map((d, i) => (
            <span
              key={i}
              className={
                "rounded-full border px-2 py-0.5 text-[10px] " +
                (d.tom === "critico"
                  ? "border-red-300 bg-red-50 text-red-700"
                  : d.tom === "atencao"
                    ? "border-amber-300 bg-amber-50 text-amber-700"
                    : "border-emerald-300 bg-emerald-50 text-emerald-700")
              }
            >
              {d.rotulo}: <b>{d.valor}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function labelField(block: NonNullable<ReturnType<typeof findBlock>>, id: string): string {
  return block.fields.find((f) => f.id === id)?.label ?? id;
}
function labelChart(t: ChartTipo): string {
  return (
    { barra: "Barra", pizza: "Pizza", linha: "Linha", area: "Área", rosca: "Rosca" } as Record<
      ChartTipo,
      string
    >
  )[t];
}

/* ============ Prévia agrupada (colapsável) ============ */
function GroupedPreview({
  block,
  cfg,
  grupos,
}: {
  block: NonNullable<ReturnType<typeof findBlock>>;
  cfg: BlockConfig;
  grupos: GroupNode[];
}) {
  return (
    <div className="max-h-[600px] overflow-auto p-2">
      {grupos.map((g, i) => (
        <GroupNodeView key={i} block={block} cfg={cfg} node={g} />
      ))}
    </div>
  );
}

function GroupNodeView({
  block,
  cfg,
  node,
}: {
  block: NonNullable<ReturnType<typeof findBlock>>;
  cfg: BlockConfig;
  node: GroupNode;
}) {
  // Nível 0 e 1 abertos por padrão se houver poucos dados, senão apenas nível 0
  const [open, setOpen] = useState(node.nivel === 0 || (node.nivel === 1 && node.rows.length < 50));
  const nome =
    block.fields.find((f) => f.id === cfg.groupBy?.[node.nivel])?.label ??
    `Nível ${node.nivel + 1}`;
  const numeric = cfg.fields.filter((id) => node.stats[id]);
  return (
    <div className="mb-1 rounded border" style={{ marginLeft: node.nivel * 12 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 bg-muted/40 px-2 py-1 text-left text-xs hover:bg-muted"
      >
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        <span className="text-muted-foreground">{nome}:</span>
        <span className="font-semibold">{node.label}</span>
        <span className="ml-auto tabular-nums text-muted-foreground">
          {node.rows.length} linha(s)
        </span>
        {numeric.slice(0, 3).map((f) => (
          <span key={f} className="rounded bg-primary/10 px-1.5 text-[10px] text-primary">
            Σ {labelField(block, f)}: {fmtCell(node.stats[f].soma, f)}
          </span>
        ))}
      </button>
      {open &&
        (node.children.length ? (
          <div className="p-1">
            {node.children.map((c, i) => (
              <GroupNodeView key={i} block={block} cfg={cfg} node={c} />
            ))}
          </div>
        ) : (
          <BlockTable block={block} cfg={cfg} rows={node.rows.slice(0, 50)} />
        ))}
    </div>
  );
}

/* ============ Etapa 5 · Grupos & Gráficos ============ */

function StepGruposGraficos({
  blocks,
  update,
}: {
  blocks: BlockConfig[];
  update: (id: string, patch: Partial<BlockConfig>) => void;
}) {
  if (!blocks.length)
    return <EmptyState title="Nenhum bloco selecionado" description="Volte à Etapa 1." />;
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">
        Etapa 5 · Agrupamentos em árvore e gráficos configuráveis
      </h2>
      <p className="text-xs text-muted-foreground">
        Agrupe as linhas em até 4 níveis (ex.: Unidade → Setor → Cargo → Profissional) e adicione
        gráficos por bloco. Subtotais aparecem em cada grupo e no PDF/Excel.
      </p>
      {blocks.map((cfg) => {
        const b = findBlock(cfg.blockId);
        if (!b) return null;
        const gb = cfg.groupBy ?? [];
        const charts = cfg.charts ?? [];
        const groupables = b.fields.filter((f) => cfg.fields.includes(f.id)); // Liberado todos para agrupar se necessário
        return (
          <div key={cfg.blockId} className="rounded-md border p-3">
            <div className="mb-2 text-sm font-semibold">{b.label}</div>

            <div className="mb-3 space-y-2 rounded bg-muted/20 p-2">
              <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <Layers className="h-3.5 w-3.5" /> Agrupamento em árvore
              </div>
              {gb.length === 0 && (
                <div className="text-[11px] text-muted-foreground">
                  Sem agrupamento (tabela plana).
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {gb.map((g, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"
                  >
                    {idx + 1}. {labelField(b, g)}
                    <button
                      onClick={() =>
                        update(cfg.blockId, { groupBy: gb.filter((_, i) => i !== idx) })
                      }
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                {gb.length < 4 && groupables.length > 0 && (
                  <Select
                    value="__add__"
                    onValueChange={(v) =>
                      v !== "__add__" && update(cfg.blockId, { groupBy: [...gb, v] })
                    }
                  >
                    <SelectTrigger className="h-7 w-52 text-xs">
                      <SelectValue placeholder="Adicionar nível…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__add__">Adicionar nível…</SelectItem>
                      {groupables
                        .filter((f) => !gb.includes(f.id))
                        .map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.label}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>

            <div className="space-y-2 rounded bg-muted/20 p-2">
              <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5" /> Gráficos deste bloco
              </div>
              {charts.map((c, idx) => (
                <div key={c.id} className="grid gap-2 rounded border bg-card p-2 sm:grid-cols-5">
                  <Select
                    value={c.tipo}
                    onValueChange={(v) =>
                      atualizarChart(cfg, idx, { tipo: v as ChartTipo }, update)
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(["barra", "pizza", "rosca", "linha", "area"] as ChartTipo[]).map((t) => (
                        <SelectItem key={t} value={t}>
                          {labelChart(t)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={c.xField}
                    onValueChange={(v) => atualizarChart(cfg, idx, { xField: v }, update)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      {b.fields
                        .filter((f) => cfg.fields.includes(f.id) && f.tipo !== "number")
                        .map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.label}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={c.yField}
                    onValueChange={(v) => atualizarChart(cfg, idx, { yField: v }, update)}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Valor" />
                    </SelectTrigger>
                    <SelectContent>
                      {b.fields
                        .filter((f) => cfg.fields.includes(f.id) && f.tipo === "number")
                        .map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.label}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={3}
                    max={40}
                    value={c.top ?? 12}
                    onChange={(e) =>
                      atualizarChart(
                        cfg,
                        idx,
                        { top: Math.max(3, Math.min(40, Number(e.target.value) || 12)) },
                        update,
                      )
                    }
                    className="h-8 text-xs"
                    placeholder="Top N"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      update(cfg.blockId, { charts: charts.filter((_, i) => i !== idx) })
                    }
                  >
                    <X className="mr-1 h-3 w-3" /> Remover
                  </Button>
                </div>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() => adicionarChart(b, cfg, update)}
                disabled={!b.fields.some((f) => cfg.fields.includes(f.id) && f.tipo === "number")}
              >
                <Plus className="mr-1 h-3 w-3" /> Adicionar gráfico
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function atualizarChart(
  cfg: BlockConfig,
  idx: number,
  patch: Partial<ChartSpec>,
  update: (id: string, p: Partial<BlockConfig>) => void,
) {
  const arr = [...(cfg.charts ?? [])];
  arr[idx] = { ...arr[idx], ...patch };
  update(cfg.blockId, { charts: arr });
}

function adicionarChart(
  b: NonNullable<ReturnType<typeof findBlock>>,
  cfg: BlockConfig,
  update: (id: string, p: Partial<BlockConfig>) => void,
) {
  const xField =
    b.fields.find((f) => cfg.fields.includes(f.id) && f.tipo !== "number")?.id ??
    b.fields.find((f) => cfg.fields.includes(f.id))?.id ??
    b.fields[0].id;
  const yField = b.fields.find((f) => cfg.fields.includes(f.id) && f.tipo === "number")?.id;
  if (!yField) return;
  const nova: ChartSpec = {
    id: crypto.randomUUID(),
    tipo: (b.graficos?.[0] ?? "barra") as ChartTipo,
    xField,
    yField,
    top: 12,
  };
  update(cfg.blockId, { charts: [...(cfg.charts ?? []), nova] });
}

function BlockTable({
  block,
  cfg,
  rows,
}: {
  block: NonNullable<ReturnType<typeof findBlock>>;
  cfg: BlockConfig;
  rows: Row[];
}) {
  if (!cfg.fields.length)
    return (
      <div className="p-3 text-xs text-muted-foreground">
        Nenhum campo selecionado para este bloco.
      </div>
    );
  if (!rows.length) return <div className="p-3 text-xs text-muted-foreground">Sem dados.</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-muted/40">
            {cfg.fields.map((id) => {
              const f = block.fields.find((x) => x.id === id);
              return (
                <th
                  key={id}
                  className={
                    "px-2 py-1.5 text-left font-semibold " +
                    (f?.tipo === "number" ? "text-right" : "")
                  }
                >
                  {f?.label ?? id}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {cfg.fields.map((id) => {
                const f = block.fields.find((x) => x.id === id);
                return (
                  <td
                    key={id}
                    className={
                      "px-2 py-1 " + (f?.tipo === "number" ? "text-right tabular-nums" : "")
                    }
                  >
                    {fmtCell(r[id], id)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatsBar({
  rows,
  fields,
  block,
}: {
  rows: Row[];
  fields: string[];
  block: NonNullable<ReturnType<typeof findBlock>>;
}) {
  const isSalarial = fields.some(f => f.startsWith("salario_") || f === "vencimento_liquido");
  const nums = numericFields(rows).filter((f) => fields.includes(f));
  if (!nums.length || !rows.length) return null;
  return (
    <div className="border-t bg-primary/5 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-primary">
        <TrendingUp className="h-3.5 w-3.5" /> 
        {isSalarial ? "Total Geral Salarial" : "Totais e Agregações"}
      </div>
      <div className="grid gap-2 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
        {nums.map((f) => {
          const s = statsFor(rows, f);
          const rot = block.fields.find((x) => x.id === f)?.label ?? f;
          return (
            <div key={f} className="rounded border bg-card px-2 py-1.5">
              <div className="mb-0.5 font-semibold">{rot}</div>
              <div className="grid grid-cols-3 gap-x-2 text-muted-foreground">
                <span>
                  Soma <b className="text-foreground">{fmtCell(s.soma, f)}</b>
                </span>
                <span>
                  Média <b className="text-foreground">{fmtCell(s.media, f)}</b>
                </span>
                <span>
                  Mediana <b className="text-foreground">{fmtCell(s.mediana, f)}</b>
                </span>
                <span>
                  Mín <b className="text-foreground">{fmtCell(s.minimo, f)}</b>
                </span>
                <span>
                  Máx <b className="text-foreground">{fmtCell(s.maximo, f)}</b>
                </span>
                <span>
                  Desvio <b className="text-foreground">{fmtCell(s.desvio, f)}</b>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============ Etapa 6 · Exportar ============ */

function StepExportar({
  tipo,
  blocks,
  textFilter,
  filtrosAvancados,
  formato,
  setFormato,
  gerando,
  setGerando,
  nomeAtual,
  isSalarial,
  mode
}: {
  tipo: TipoRelatorio;
  blocks: BlockConfig[];
  textFilter: string;
  filtrosAvancados: { 
    unidades: string[]; 
    cargos: string[]; 
    vinculos: string[]; 
    status: string[];
    faixaBase: { min: string; max: string };
    faixaBruto: { min: string; max: string };
    faixaLiquido: { min: string; max: string };
  };
  formato: Formato;
  setFormato: (f: Formato) => void;
  gerando: boolean;
  setGerando: (b: boolean) => void;
  nomeAtual?: string;
  isSalarial?: boolean;
  mode?: string;
}) {
  const isSalariosAtivo = tipo === "rh" || isSalarial || mode === "salarial_rapido";
  const { has: hasPermissao } = usePermissions();
  const { data: meExport } = useCurrentUser();
  const canExport = !!meExport?.is_master || hasPermissao("relatorio.exportar");
  const { built, loading, error, truncadoProfissionais, limiteProfissionais } =
    useBuiltBlocks(blocks, textFilter, filtrosAvancados, isSalariosAtivo);
  const ger = useGerencial();

  const parecer = useMemo(() => (ger.data ? ger.data.resumoExecutivo : []), [ger.data]);
  const alertas = useMemo(() => (ger.data ? ger.data.alertas : []), [ger.data]);
  const indice = useMemo<IndiceAutomatico | null>(() => {
    if (!ger.data || !built.length) return null;
    return calcularIndice({
      aggregate: ger.data,
      blocos: built.map((b) => ({ block: b.block, rows: b.rawRows, fields: b.cfg.fields })),
    });
  }, [ger.data, built]);
  const pareceres = useMemo<ParecerBloco[]>(
    () => built.map((b) => {
      try {
        return parecerPorBloco(b.block, b.rawRows, b.cfg.fields);
      } catch (e) {
        console.error(`Erro ao gerar parecer para bloco ${b.block.id}:`, e);
        return { 
          blockId: b.block.id, 
          titulo: b.block.label,
          frases: [], 
          destaques: [] 
        };
      }
    }),
    [built],
  );

  if (loading)
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Preparando exportação…
      </div>
    );
  if (error)
    return <EmptyState title="Falha" description={String((error as Error)?.message ?? "")} />;

  async function gerar() {
    if (!canExport) {
      toast.error("Você não tem permissão para exportar relatórios.");
      return;
    }
    if (!built.length) {
      toast.error("Nenhum bloco para exportar.");
      return;
    }
    setGerando(true);
    try {
      const salarial = built.find((b) => b.block.id === BLOCO_SALARIAL_ID);
      let consolidadosExp: BlocoExport[] = [];
      if (salarial) {
        try {
          consolidadosExp = construirConsolidadosSalariais(salarial.rawRows).map((t) => ({
            titulo: t.titulo,
            descricao: t.descricao,
            colunas: t.colunas,
            linhas: t.linhas,
          }));
        } catch (e) {
          console.error("Erro ao construir consolidados salariais para exportação:", e);
        }
      }
      const analiticos: BlocoExport[] = built.map(({ cfg, block, rows, grupos }) => ({

        titulo: block.label,
        descricao: block.descricao,
        colunas: cfg.fields.map((id) => {
          const f = block.fields.find((x) => x.id === id);
          return { header: f?.label ?? id, key: id };
        }),
        linhas: rows,
        grupos: grupos ?? undefined,
        groupByLabels: cfg.groupBy?.map((id) => block.fields.find((f) => f.id === id)?.label ?? id),
      }));
      const blocosExp: BlocoExport[] = [...consolidadosExp, ...analiticos];

      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `relatorio-${tipo}-${stamp}`;
      const tituloRel = `Relatório Gerencial — ${labelTipo(tipo)}`;
      const subtitulo =
        `Gerado em ${new Date().toLocaleString("pt-BR")} · ${blocosExp.length} bloco(s)` +
        (truncadoProfissionais
          ? ` · ATENÇÃO: lista de profissionais cortada no limite de ${limiteProfissionais.toLocaleString("pt-BR")} registros`
          : "");
      if (formato === "pdf") {
        await exportarPdfMulti({
          filename,
          titulo: tituloRel,
          subtitulo,
          resumo: parecer,
          blocos: blocosExp,
        });
        toast.success("PDF institucional gerado.");
      } else if (formato === "pdf_abnt") {
        await exportarPdfAbnt({
          filename: `${filename}-abnt`,
          titulo: tituloRel,
          subtitulo,
          resumo: parecer,
          indice: indice ?? undefined,
          pareceres,
          blocos: blocosExp,
        });
        toast.success("PDF ABNT gerado.");
      } else if (formato === "word") {
        exportarWord({
          filename,
          titulo: tituloRel,
          subtitulo,
          resumo: parecer,
          indice: indice ?? undefined,
          pareceres,
          blocos: blocosExp,
        });
        toast.success("Documento Word gerado.");
      } else if (formato === "excel") {
        exportarExcelMulti({ filename, blocos: blocosExp });
        toast.success("Excel multi-aba gerado.");
      } else {
        exportarCsvMulti({ filenamePrefix: filename, blocos: blocosExp });
        toast.success(`${blocosExp.length} arquivo(s) CSV gerado(s).`);
      }
      registrarHistorico({
        nome: nomeAtual?.trim() || `Relatório ${labelTipo(tipo)}`,
        tipo: tipo as import("@/lib/relatorio-inteligente/modelos").TipoRelatorioSalvo,
        formato,
        qtdBlocos: blocosExp.length,
      });
    } catch (e) {
      toast.error("Falha ao gerar: " + String((e as Error)?.message ?? e));
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-semibold uppercase text-muted-foreground">Etapa 7 · Exportar</h2>

      {truncadoProfissionais && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          A lista de profissionais atingiu o limite de{" "}
          {limiteProfissionais.toLocaleString("pt-BR")} registros e foi cortada:
          o arquivo exportado não contém todos os profissionais. O aviso também
          vai no subtítulo do relatório.
        </p>
      )}
      {indice && <IndiceCard indice={indice} />}

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-md border-l-4 border-primary/70 bg-primary/5 p-3">
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase text-primary">
            <Sparkles className="h-3.5 w-3.5" /> Parecer Executivo (automático)
          </div>
          <ul className="space-y-1 text-sm">
            {parecer.map((p, i) => (
              <li key={i}>• {p}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-md border bg-card p-3">
          <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
            Alertas da Gestão
          </div>
          {alertas.length === 0 ? (
            <div className="text-sm text-emerald-700">
              <CheckCircle2 className="mr-1 inline h-4 w-4" /> Nenhum alerta detectado.
            </div>
          ) : (
            <ul className="space-y-1 text-sm">
              {alertas.slice(0, 8).map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <AlertTriangle
                    className={
                      "h-3.5 w-3.5 " +
                      (a.gravidade === "vermelho" ? "text-red-600" : "text-amber-600")
                    }
                  />
                  {a.titulo}
                  {a.quantidade != null && (
                    <span className="ml-auto rounded bg-muted px-2 text-xs">{a.quantidade}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-md border p-3">
        <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
          Blocos incluídos ({built.length})
        </div>
        <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {built.map(({ block, rows }, i) => (
            <li
              key={block.id}
              className="flex items-center justify-between rounded border bg-muted/20 px-2 py-1 text-xs"
            >
              <span>
                {i + 1}. {block.label}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {rows.length.toLocaleString("pt-BR")} linha(s)
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-md border bg-card p-3">
        <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Formato</div>
        <RadioGroup
          value={formato}
          onValueChange={(v) => setFormato(v as Formato)}
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
        >
          {[
            { v: "pdf" as const, l: "PDF Institucional (multi-bloco com sumário)" },
            { v: "pdf_abnt" as const, l: "PDF ABNT (capa, sumário, Times 12, 1,5)" },
            { v: "word" as const, l: "Word (.doc — editável no MS Word)" },
            { v: "excel" as const, l: "Excel (uma aba por bloco)" },
            { v: "csv" as const, l: "CSV (um arquivo por bloco)" },
          ].map(({ v, l }) => (
            <label
              key={v}
              className={
                "cursor-pointer rounded-md border p-2 text-sm " +
                (formato === v ? "border-primary bg-primary/5" : "hover:bg-muted/50")
              }
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value={v} id={`f-${v}`} />
                <label htmlFor={`f-${v}`} className="cursor-pointer">
                  {l}
                </label>
              </div>
            </label>
          ))}
        </RadioGroup>
        <div className="mt-3 flex justify-end">
          <Button onClick={gerar} disabled={gerando || !built.length || !canExport} title={canExport ? undefined : "Sem permissão para exportar"}>
            {gerando ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-1 h-4 w-4" />
            )}
            Gerar Relatório
          </Button>
        </div>
      </div>
    </div>
  );
}

function labelTipo(t: TipoRelatorio) {
  return (
    {
      executivo: "Executivo",
      tecnico: "Técnico",
      administrativo: "Administrativo",
      rh: "RH",
      auditoria: "Auditoria",
      personalizado: "Personalizado",
    } as Record<TipoRelatorio, string>
  )[t];
}

/* ============ Onda D · Modelos Salvos / Favoritos / Histórico ============ */

function ModelosBar({
  current,
  onLoad,
  onSaved,
  podeSalarial,
}: {
  current: {
    tipo: TipoRelatorio;
    blocks: BlockConfig[];
    textFilter: string;
    formato: Formato;
    id: string | null;
    nome: string;
    filtrosAvancados?: any;
  };
  onLoad: (m: ModeloSalvo) => void;
  onSaved: (m: ModeloSalvo) => void;
  podeSalarial: boolean;
}) {
  const [modelos, setModelos] = useState<ModeloSalvo[]>(() => listarModelos());
  const [historico, setHistorico] = useState<EntradaHistorico[]>(() => listarHistorico());
  const [openSave, setOpenSave] = useState(false);
  const [openList, setOpenList] = useState(false);
  const [openHist, setOpenHist] = useState(false);
  const [nome, setNome] = useState(current.nome ?? "");
  const [descricao, setDescricao] = useState("");

  function refresh() {
    setModelos(listarModelos());
    setHistorico(listarHistorico());
  }

  function salvar(comoNovo: boolean) {
    if (!nome.trim()) {
      toast.error("Informe um nome para o modelo.");
      return;
    }
    const m = salvarModelo({
      id: comoNovo ? undefined : (current.id ?? undefined),
      nome: nome.trim(),
      descricao: descricao.trim() || undefined,
      tipo: current.tipo as ModeloSalvo["tipo"],
      blocks: current.blocks,
      textFilter: current.textFilter,
      formato: current.formato,
      filtrosAvancados: current.filtrosAvancados,
    });
    onSaved(m);
    refresh();
    setOpenSave(false);
    toast.success(comoNovo ? "Modelo salvo como novo." : "Modelo salvo.");
  }

  function baixarModelo(m: ModeloSalvo) {
    const blob = new Blob([exportarModeloJson(m)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${m.nome.replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function importar(file: File) {
    try {
      const raw = await file.text();
      // Revalida contra a permissão de quem importa antes de salvar.
      const { removidos } = importarModeloJson(raw, podeSalarial);
      refresh();
      if (removidos.length) {
        toast.warning(
          `Modelo importado sem ${removidos.length} item(ns) que exigem ` +
            `permissão de dados salariais: ${removidos.join("; ")}.`,
        );
      } else {
        toast.success("Modelo importado.");
      }
    } catch (e) {
      toast.error("Falha ao importar: " + String((e as Error)?.message ?? e));
    }
  }

  const favoritos = modelos.filter((m) => m.favorito);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2">
      <span className="text-xs font-semibold uppercase text-muted-foreground">Modelos</span>
      {current.nome && (
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
          Atual: {current.nome}
        </span>
      )}

      {favoritos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {favoritos.slice(0, 5).map((m) => (
            <button
              key={m.id}
              onClick={() => onLoad(m)}
              className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-800 hover:bg-amber-100"
            >
              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
              {m.nome}
            </button>
          ))}
        </div>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Dialog
          open={openSave}
          onOpenChange={(o) => {
            setOpenSave(o);
            if (o) setNome(current.nome ?? "");
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <Save className="mr-1 h-3.5 w-3.5" /> Salvar modelo
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Salvar modelo</DialogTitle>
            </DialogHeader>
            <div className="space-y-2">
              <div>
                <Label className="text-xs">Nome</Label>
                <Input
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Relatório mensal da Secretaria"
                />
              </div>
              <div>
                <Label className="text-xs">Descrição (opcional)</Label>
                <Textarea
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  rows={2}
                />
              </div>
              <div className="text-xs text-muted-foreground">
                {current.blocks.length} bloco(s) · tipo {labelTipo(current.tipo)} · formato{" "}
                {current.formato}
              </div>
            </div>
            <DialogFooter className="gap-2">
              {current.id && (
                <Button variant="outline" onClick={() => salvar(false)}>
                  Atualizar existente
                </Button>
              )}
              <Button onClick={() => salvar(true)}>Salvar como novo</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={openList}
          onOpenChange={(o) => {
            setOpenList(o);
            if (o) refresh();
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <FolderOpen className="mr-1 h-3.5 w-3.5" /> Meus modelos ({modelos.length})
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Meus modelos</DialogTitle>
            </DialogHeader>
            <div className="mb-2 flex items-center gap-2">
              <label className="cursor-pointer rounded-md border px-2 py-1 text-xs hover:bg-muted">
                <Upload className="mr-1 inline h-3 w-3" /> Importar JSON
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importar(f);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
            {modelos.length === 0 ? (
              <div className="rounded border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
                Nenhum modelo salvo ainda.
              </div>
            ) : (
              <ul className="max-h-[50vh] space-y-1 overflow-auto">
                {modelos.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center gap-2 rounded border bg-card p-2 text-sm"
                  >
                    <button
                      onClick={() => {
                        toggleFavorito(m.id);
                        refresh();
                      }}
                      title="Favoritar"
                    >
                      {m.favorito ? (
                        <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                      ) : (
                        <StarOff className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{m.nome}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {labelTipo(m.tipo as TipoRelatorio)} · {m.blocks.length} bloco(s) ·
                        atualizado {new Date(m.atualizadoEm).toLocaleString("pt-BR")}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onLoad(m);
                        setOpenList(false);
                      }}
                    >
                      Carregar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => baixarModelo(m)}
                      title="Baixar JSON"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (confirm(`Excluir "${m.nome}"?`)) {
                          excluirModelo(m.id);
                          refresh();
                        }
                      }}
                      title="Excluir"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </DialogContent>
        </Dialog>

        <Dialog
          open={openHist}
          onOpenChange={(o) => {
            setOpenHist(o);
            if (o) refresh();
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <History className="mr-1 h-3.5 w-3.5" /> Histórico ({historico.length})
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Histórico de gerações</DialogTitle>
            </DialogHeader>
            {historico.length === 0 ? (
              <div className="rounded border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
                Nenhuma geração registrada.
              </div>
            ) : (
              <>
                <ul className="max-h-[50vh] space-y-1 overflow-auto text-sm">
                  {historico.map((h) => (
                    <li key={h.id} className="flex items-center gap-2 rounded border bg-card p-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{h.nome}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {labelTipo(h.tipo as TipoRelatorio)} · {h.formato} · {h.qtdBlocos}{" "}
                          bloco(s) · {new Date(h.geradoEm).toLocaleString("pt-BR")}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <DialogFooter>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      limparHistorico();
                      refresh();
                    }}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Limpar histórico
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
