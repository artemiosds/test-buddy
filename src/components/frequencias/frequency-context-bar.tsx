import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Lock,
  Search,
  Star,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ALL_UNITS } from "@/lib/unidade-escopo";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  alternarFavorito,
  correspondeBusca,
  interpretarPreferencias,
  registrarRecente,
  secoesDoSeletor,
  situacaoCompetencia,
  situacaoEnvioFolha,
  type SeletorPreferencias,
  type SituacaoTom,
} from "./frequency-context-bar-utils";

/**
 * Barra de contexto da folha de frequência (rolagem normal, não acompanha a grade): COMPETÊNCIA / UNIDADE / SETOR.
 *
 * Recolhível para uma linha de resumo (competência · unidade · setor +
 * botão Trocar), liberando a grade no tablet/PC. Recolhe ao concluir a
 * seleção do setor (ou ao escolher Todas as unidades, quando não há setor
 * a selecionar) e pelo botão Recolher; expandir é sempre manual. A
 * preferência recolhida/expandida fica no navegador, por usuário e tipo de
 * folha, então a próxima visita já abre como a pessoa deixou. Sem
 * competência ou sem unidade selecionada a barra nunca recolhe.
 *
 * Somente apresentação e seleção. Quem troca o contexto é a página, sempre
 * pelo mecanismo atual (flush do autosave antes de aplicar); esta barra não
 * salva, não altera regra, permissão nem dado. Favoritas e últimas usadas
 * ficam no navegador, por usuário e tipo de folha (sem migration).
 * Contagens e situação de envio vêm de consultas leves somente leitura,
 * nas mesmas tabelas que a página já consulta, e só aparecem quando a
 * consulta conclui — nunca como zero inventado.
 */

export type FrequencyContextBarCompetencia = {
  id: string;
  mes: number;
  ano: number;
  status?: string | null;
};

export type FrequencyContextBarUnidade = {
  id: string;
  nome: string;
  sigla?: string | null;
};

export type FrequencyContextBarSetor = {
  id: string;
  nome: string;
  /** Status da folha do setor na competência, quando já consultado pela página. */
  status?: string | null;
};

export type FrequencyContextBarProps = {
  tipo: "efetivos" | "contratados";
  usuarioId?: string | null;
  competencias: FrequencyContextBarCompetencia[];
  competenciaId: string;
  /** Competência ativa do sistema (mês atual de trabalho), quando conhecida. */
  competenciaAtualId?: string | null;
  onCompetencia: (id: string) => void;
  unidades: FrequencyContextBarUnidade[];
  unidadeId: string;
  onUnidade: (id: string) => void;
  podeTodasUnidades: boolean;
  unidadeTravada?: boolean;
  setores: FrequencyContextBarSetor[];
  setoresSelecionados: string[];
  onSetores: (ids: string[]) => void;
  semSetorAtivo: boolean;
  onSemSetor: () => void;
  /** Profissionais por setor na unidade (mesma regra de vínculo da página). */
  contagemPorSetor?: ReadonlyMap<string, number> | null;
  profissionaisSemSetor?: number | null;
  totalProfissionaisUnidade?: number | null;
  setorIndisponivel?: boolean;
};

const MESES = [
  "JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO",
  "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO",
];

const TOM_CLASSES: Record<SituacaoTom, string> = {
  aberta: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  enviada: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  aprovada: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  fechada: "border-border bg-muted text-muted-foreground",
  pendente: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  neutra: "border-border bg-muted/60 text-muted-foreground",
};

function SituacaoChip({ label, tom }: { label: string; tom: SituacaoTom }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        TOM_CLASSES[tom],
      )}
    >
      {label}
    </span>
  );
}

function rotuloProfissionais(total: number): string {
  return total === 1 ? "1 PROFISSIONAL" : `${total} PROFISSIONAIS`;
}

/** Mesma classificação de vínculo usada nas contagens existentes das páginas. */
function pertenceAoTipo(profissional: any, tipo: "efetivos" | "contratados"): boolean {
  const natureza = String(profissional?.vinculos?.natureza ?? "").toLowerCase();
  const nomeVinculo = String(profissional?.vinculos?.nome ?? "").toLowerCase();
  const terceirizado = natureza.includes("terceir") || nomeVinculo.includes("terceir");
  const estatutario =
    natureza.includes("estatut") || natureza.includes("efetiv") ||
    nomeVinculo.includes("efetiv") || nomeVinculo.includes("estatut");
  const comissionado = natureza.includes("comission") || nomeVinculo.includes("comission");
  return tipo === "efetivos"
    ? !terceirizado && (estatutario || comissionado)
    : !terceirizado && !estatutario && !comissionado;
}

function usePreferenciasSeletor(tipo: string, usuarioId?: string | null) {
  const chave = `hsm-freq-seletores:${usuarioId || "anon"}:${tipo}`;
  const [preferencias, setPreferencias] = useState<SeletorPreferencias>(() => {
    try {
      return interpretarPreferencias(window.localStorage.getItem(chave));
    } catch {
      return interpretarPreferencias(null);
    }
  });

  // Troca de usuário/tipo na mesma tela recarrega as preferências dele.
  useEffect(() => {
    try {
      setPreferencias(interpretarPreferencias(window.localStorage.getItem(chave)));
    } catch {
      setPreferencias(interpretarPreferencias(null));
    }
  }, [chave]);

  const atualizar = (proximas: SeletorPreferencias) => {
    setPreferencias(proximas);
    try {
      window.localStorage.setItem(chave, JSON.stringify(proximas));
    } catch {
      /* Preferência opcional do navegador; seleção continua funcionando. */
    }
  };
  return { preferencias, atualizar };
}

function BotaoEstrela({
  favorito,
  rotulo,
  onAlternar,
}: {
  favorito: boolean;
  rotulo: string;
  onAlternar: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={favorito ? `Desfavoritar ${rotulo}` : `Favoritar ${rotulo}`}
      aria-pressed={favorito}
      title={favorito ? "Desfavoritar" : "Favoritar"}
      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-amber-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={(event) => {
        event.stopPropagation();
        onAlternar();
      }}
    >
      <Star className={cn("h-5 w-5", favorito && "fill-amber-400 text-amber-500")} aria-hidden="true" />
    </button>
  );
}

function BuscaPainel({
  valor,
  onChange,
  placeholder,
  rotulo,
}: {
  valor: string;
  onChange: (valor: string) => void;
  placeholder: string;
  rotulo: string;
}) {
  return (
    <div className="relative shrink-0">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        value={valor}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={rotulo}
        autoFocus
        className="h-11 rounded-xl pl-9 text-sm uppercase"
      />
    </div>
  );
}

const CLASSE_BLOCO =
  "flex min-h-[4.25rem] w-full min-w-0 items-center gap-3 rounded-2xl border border-border/70 bg-background px-3 py-2.5 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 sm:px-4";
const CLASSE_ROTULO_BLOCO =
  "block text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground";
const CLASSE_VALOR_BLOCO =
  "block truncate text-base font-bold uppercase leading-tight text-foreground sm:text-lg";
const CLASSE_PAINEL =
  "flex max-h-[min(72vh,34rem)] w-[min(94vw,30rem)] flex-col gap-2 overflow-hidden rounded-2xl p-3";

export function FrequencyContextBar(props: FrequencyContextBarProps) {
  const {
    tipo, usuarioId, competencias, competenciaId, competenciaAtualId, onCompetencia,
    unidades, unidadeId, onUnidade, podeTodasUnidades, unidadeTravada,
    setores, setoresSelecionados, onSetores, semSetorAtivo, onSemSetor,
    contagemPorSetor, profissionaisSemSetor, totalProfissionaisUnidade, setorIndisponivel,
  } = props;

  const { preferencias, atualizar } = usePreferenciasSeletor(tipo, usuarioId);
  const [unidadeAberta, setUnidadeAberta] = useState(false);
  const [setorAberto, setSetorAberto] = useState(false);
  const [competenciasAberta, setCompetenciasAberta] = useState(false);
  const [buscaUnidade, setBuscaUnidade] = useState("");
  const [buscaSetor, setBuscaSetor] = useState("");
  const [buscaCompetencia, setBuscaCompetencia] = useState("");

  /* Barra recolhida em uma linha: preferência só de apresentação, no
     navegador, por usuário e tipo de folha (mesmo padrão das favoritas).
     Não dispara nenhum callback: trocar contexto continua sendo da página,
     com o flush do autosave antes de aplicar. */
  const chaveRecolhida = `hsm-freq-barra-recolhida:${usuarioId || "anon"}:${tipo}`;
  const [recolhida, setRecolhida] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(chaveRecolhida) === "1";
    } catch {
      return false;
    }
  });
  // Troca de usuário/tipo na mesma tela recarrega a preferência dele.
  useEffect(() => {
    try {
      setRecolhida(window.localStorage.getItem(chaveRecolhida) === "1");
    } catch {
      setRecolhida(false);
    }
  }, [chaveRecolhida]);
  const definirRecolhida = (valor: boolean) => {
    setRecolhida(valor);
    try {
      window.localStorage.setItem(chaveRecolhida, valor ? "1" : "0");
    } catch {
      /* Preferência opcional do navegador; a barra continua funcionando. */
    }
  };

  const unidadeReal = unidadeId && unidadeId !== ALL_UNITS ? unidadeId : null;
  const unidadeSelecionada = unidades.find((unidade) => unidade.id === unidadeId);
  const competenciaSelecionada = competencias.find((item) => item.id === competenciaId);
  const indiceCompetencia = competencias.findIndex((item) => item.id === competenciaId);

  /* Situação dos cartões: folhas desta unidade/tipo em cada competência.
     Somente leitura, nas mesmas tabelas do status por setor da página. */
  const { data: folhasPorCompetencia } = useQuery({
    queryKey: ["freq-barra-folhas-competencia", tipo, unidadeReal],
    enabled: !!unidadeReal,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("frequencias")
        .select("status, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", tipo)
        .eq("competencia_unidades.unidade_id", unidadeReal as string)
        .is("deleted_at", null)
        .limit(1000);
      if (error) throw error;
      const mapa = new Map<string, string[]>();
      for (const folha of (data ?? []) as any[]) {
        const compId = String(folha.competencia_unidades?.competencia_id ?? "");
        if (!compId) continue;
        mapa.set(compId, [...(mapa.get(compId) ?? []), String(folha.status ?? "")]);
      }
      return mapa;
    },
  });

  /* Situação de envio por unidade: só consulta quando o painel abre. */
  const { data: folhasPorUnidade } = useQuery({
    queryKey: ["freq-barra-folhas-unidade", tipo, competenciaId],
    enabled: unidadeAberta && !!competenciaId,
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("frequencias")
        .select("status, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", tipo)
        .eq("competencia_unidades.competencia_id", competenciaId)
        .is("deleted_at", null)
        .limit(1000);
      if (error) throw error;
      const mapa = new Map<string, string[]>();
      for (const folha of (data ?? []) as any[]) {
        const id = String(folha.competencia_unidades?.unidade_id ?? "");
        if (!id) continue;
        mapa.set(id, [...(mapa.get(id) ?? []), String(folha.status ?? "")]);
      }
      return mapa;
    },
  });

  /* Profissionais por unidade: só consulta quando o painel abre. */
  const { data: profissionaisPorUnidade } = useQuery({
    queryKey: ["freq-barra-profissionais-unidade", tipo],
    enabled: unidadeAberta,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, unidade_id, vinculos!inner(natureza, nome)")
        .is("deleted_at", null)
        .not("status", "in", "(inativo)")
        .limit(5000);
      if (error) throw error;
      const mapa = new Map<string, number>();
      for (const profissional of (data ?? []) as any[]) {
        if (!profissional.unidade_id || !pertenceAoTipo(profissional, tipo)) continue;
        const id = String(profissional.unidade_id);
        mapa.set(id, (mapa.get(id) ?? 0) + 1);
      }
      return mapa;
    },
  });

  /* Cartões: janela de meses recentes em volta da competência selecionada,
     do mais antigo para o mais novo, como um calendário. */
  const cartoesCompetencia = useMemo(() => {
    const tamanho = 6;
    const inicio = Math.min(
      Math.max(indiceCompetencia - 2, 0),
      Math.max(competencias.length - tamanho, 0),
    );
    return competencias.slice(inicio, inicio + tamanho).reverse();
  }, [competencias, indiceCompetencia]);

  const competenciaAnterior = indiceCompetencia >= 0 ? competencias[indiceCompetencia + 1] : undefined;
  const competenciaProxima = indiceCompetencia > 0 ? competencias[indiceCompetencia - 1] : undefined;

  const situacaoDoCartao = (competencia: FrequencyContextBarCompetencia) =>
    situacaoCompetencia(
      competencia.status,
      unidadeReal ? folhasPorCompetencia?.get(competencia.id) ?? null : null,
    );

  const secoesUnidades = secoesDoSeletor(
    unidades,
    preferencias.unidadesFavoritas,
    preferencias.unidadesRecentes,
    buscaUnidade,
    (unidade) => correspondeBusca(buscaUnidade, unidade.nome, unidade.sigla),
    "TODAS AS UNIDADES",
  );

  const setoresFavoritos = unidadeReal ? preferencias.setoresFavoritos[unidadeReal] ?? [] : [];
  const setoresRecentes = unidadeReal ? preferencias.setoresRecentes[unidadeReal] ?? [] : [];
  const secoesSetores = secoesDoSeletor(
    setores,
    setoresFavoritos,
    setoresRecentes,
    buscaSetor,
    (setor) => correspondeBusca(buscaSetor, setor.nome),
    "TODOS OS SETORES",
  );

  const selecionarUnidade = (id: string) => {
    setUnidadeAberta(false);
    setBuscaUnidade("");
    if (id !== ALL_UNITS) {
      atualizar({
        ...preferencias,
        unidadesRecentes: registrarRecente(preferencias.unidadesRecentes, id),
      });
    }
    if (id !== unidadeId) onUnidade(id);
    // Todas as unidades encerra a seleção (setor fica indisponível):
    // recolhe para liberar a grade. Unidade comum não recolhe, porque a
    // etapa seguinte natural é escolher o setor.
    if (id === ALL_UNITS) definirRecolhida(true);
  };

  const alternarSetor = (id: string) => {
    const selecionando = !setoresSelecionados.includes(id);
    if (selecionando && unidadeReal) {
      atualizar({
        ...preferencias,
        setoresRecentes: {
          ...preferencias.setoresRecentes,
          [unidadeReal]: registrarRecente(setoresRecentes, id),
        },
      });
    }
    onSetores(
      selecionando
        ? [...setoresSelecionados, id]
        : setoresSelecionados.filter((item) => item !== id),
    );
  };

  const todosSetores = !semSetorAtivo && setoresSelecionados.length === 0;
  const rotuloSetor = setorIndisponivel
    ? "INDISPONÍVEL NA VISÃO CONSOLIDADA"
    : semSetorAtivo
      ? "SEM SETOR"
      : setoresSelecionados.length === 0
        ? "TODOS OS SETORES"
        : setoresSelecionados.length === 1
          ? setores.find((setor) => setor.id === setoresSelecionados[0])?.nome ?? "1 SETOR"
          : `${setoresSelecionados.length} SETORES`;
  const detalheSetor = setorIndisponivel
    ? "SELECIONE UMA UNIDADE"
    : semSetorAtivo
      ? profissionaisSemSetor != null
        ? rotuloProfissionais(profissionaisSemSetor)
        : "SOMENTE QUEM NÃO TEM SETOR"
      : totalProfissionaisUnidade != null
        ? rotuloProfissionais(totalProfissionaisUnidade)
        : null;

  const selecaoCompleta = Boolean(competenciaId && unidadeId);
  const mostrarRecolhida = recolhida && selecaoCompleta;
  const rotuloCompetenciaResumo = competenciaSelecionada
    ? `${MESES[(competenciaSelecionada.mes ?? 1) - 1]?.slice(0, 3)}/${competenciaSelecionada.ano}`
    : "SEM COMPETÊNCIA";
  const rotuloUnidadeResumo =
    unidadeId === ALL_UNITS
      ? "TODAS AS UNIDADES"
      : unidadeSelecionada?.nome ?? "SELECIONE A UNIDADE";
  const situacaoResumo = competenciaSelecionada
    ? situacaoDoCartao(competenciaSelecionada)
    : null;
  const rotuloSetorResumo = setorIndisponivel
    ? unidades.length > 0
      ? `${unidades.length} ${unidades.length === 1 ? "UNIDADE" : "UNIDADES"}`
      : "VISÃO CONSOLIDADA"
    : rotuloSetor;
  const tituloResumo =
    `Competência ${rotuloCompetenciaResumo} · Unidade ${rotuloUnidadeResumo} · Setor ${rotuloSetor}` +
    (semSetorAtivo && !setorIndisponivel
      ? " · Visualizando só profissionais sem setor — salvar e enviar continuam valendo para a folha geral da unidade."
      : "");

  return (
    <section
      aria-label="Competência, unidade e setor da folha"
      className={cn(
        "relative rounded-2xl border border-border/70 bg-card/95 shadow-md backdrop-blur supports-[backdrop-filter]:bg-card/85",
        mostrarRecolhida ? "p-1.5 sm:p-2" : "p-2 sm:p-3",
      )}
    >
      {mostrarRecolhida ? (
        /* Resumo compacto em UMA linha: libera a grade. Trocar expande;
           mês anterior/próximo continuam acessíveis sem expandir. */
        <div className="flex min-h-11 items-center gap-2" title={tituloResumo}>
          <span className="flex shrink-0 items-center gap-1.5">
            <CalendarDays className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="whitespace-nowrap text-sm font-bold uppercase text-foreground sm:text-base">
              {rotuloCompetenciaResumo}
            </span>
            {situacaoResumo && (
              <span className="hidden lg:inline-flex">
                <SituacaoChip label={situacaoResumo.label} tom={situacaoResumo.tom} />
              </span>
            )}
          </span>
          <span className="hidden shrink-0 items-center gap-1 md:flex">
            <button
              type="button"
              aria-label="Competência anterior"
              title="Mês anterior"
              disabled={!competenciaAnterior}
              onClick={() => competenciaAnterior && onCompetencia(competenciaAnterior.id)}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Próxima competência"
              title="Próximo mês"
              disabled={!competenciaProxima}
              onClick={() => competenciaProxima && onCompetencia(competenciaProxima.id)}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </span>
          <span aria-hidden="true" className="h-6 w-px shrink-0 bg-border" />
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <Building2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate text-sm font-bold uppercase text-foreground sm:text-base">
              {rotuloUnidadeResumo}
            </span>
          </span>
          <span aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-border sm:block" />
          <span className="hidden min-w-0 max-w-[30%] items-center gap-1.5 sm:flex">
            <Layers className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span
              className={cn(
                "truncate text-sm font-bold uppercase sm:text-base",
                semSetorAtivo && !setorIndisponivel
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-foreground",
              )}
            >
              {rotuloSetorResumo}
            </span>
          </span>
          <button
            type="button"
            aria-label="Expandir para trocar competência, unidade ou setor"
            aria-expanded={false}
            aria-controls={`freq-contexto-${tipo}`}
            title="Trocar competência, unidade ou setor"
            onClick={() => definirRecolhida(false)}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-primary/40 bg-primary/10 px-3 text-[11px] font-bold uppercase tracking-wide text-foreground transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Trocar
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
      <div
        id={`freq-contexto-${tipo}`}
        className={cn(
          "grid gap-2",
          selecaoCompleta
            ? "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
            : "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)]",
        )}
      >
        {/* COMPETÊNCIA */}
        <div className="min-w-0 rounded-2xl border border-border/70 bg-background px-3 py-2.5 shadow-sm sm:px-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className={CLASSE_ROTULO_BLOCO}>Competência</span>
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Competência anterior"
                title="Mês anterior"
                disabled={!competenciaAnterior}
                onClick={() => competenciaAnterior && onCompetencia(competenciaAnterior.id)}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Próxima competência"
                title="Próximo mês"
                disabled={!competenciaProxima}
                onClick={() => competenciaProxima && onCompetencia(competenciaProxima.id)}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border/70 text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <Popover open={competenciasAberta} onOpenChange={setCompetenciasAberta}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Ver todas as competências"
                    className="flex min-h-11 items-center gap-1 rounded-lg border border-border/70 px-2.5 text-[11px] font-bold uppercase tracking-wide text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Todas
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className={CLASSE_PAINEL}>
                  <BuscaPainel
                    valor={buscaCompetencia}
                    onChange={setBuscaCompetencia}
                    placeholder="BUSCAR MÊS OU ANO"
                    rotulo="Buscar competência"
                  />
                  <div className="min-h-0 flex-1 overflow-y-auto pr-1" role="listbox" aria-label="Competências">
                    {competencias
                      .filter((competencia) =>
                        correspondeBusca(
                          buscaCompetencia,
                          MESES[(competencia.mes ?? 1) - 1],
                          String(competencia.ano),
                          `${String(competencia.mes).padStart(2, "0")}/${competencia.ano}`,
                        ),
                      )
                      .map((competencia) => {
                        const situacao = situacaoDoCartao(competencia);
                        return (
                          <button
                            key={competencia.id}
                            type="button"
                            role="option"
                            aria-selected={competencia.id === competenciaId}
                            onClick={() => {
                              setCompetenciasAberta(false);
                              setBuscaCompetencia("");
                              if (competencia.id !== competenciaId) onCompetencia(competencia.id);
                            }}
                            className={cn(
                              "flex min-h-12 w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              competencia.id === competenciaId && "bg-primary/10 ring-1 ring-primary/40",
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate text-sm font-bold uppercase text-foreground">
                              {MESES[(competencia.mes ?? 1) - 1]}/{competencia.ano}
                              {competencia.id === competenciaAtualId ? " · ATUAL" : ""}
                            </span>
                            <SituacaoChip label={situacao.label} tom={situacao.tom} />
                          </button>
                        );
                      })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <div
            className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6"
            role="listbox"
            aria-label="Meses recentes"
          >
            {cartoesCompetencia.map((competencia) => {
              const selecionada = competencia.id === competenciaId;
              const situacao = situacaoDoCartao(competencia);
              return (
                <button
                  key={competencia.id}
                  type="button"
                  role="option"
                  aria-selected={selecionada}
                  title={
                    unidadeReal
                      ? "Situação derivada do status da competência e das folhas desta unidade"
                      : "Situação do cadastro da competência"
                  }
                  onClick={() => {
                    if (!selecionada) onCompetencia(competencia.id);
                  }}
                  className={cn(
                    "flex min-h-[3.75rem] min-w-0 flex-col items-start justify-center gap-1 rounded-xl border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selecionada
                      ? "border-primary bg-primary/10 ring-2 ring-primary/40"
                      : "border-border/70 bg-card hover:border-primary/40 hover:bg-muted/50",
                  )}
                >
                  <span className="w-full truncate text-[13px] font-bold uppercase leading-tight text-foreground">
                    {MESES[(competencia.mes ?? 1) - 1]?.slice(0, 3)}/{String(competencia.ano).slice(2)}
                  </span>
                  <span className="flex w-full flex-wrap items-center gap-1">
                    <SituacaoChip label={situacao.label} tom={situacao.tom} />
                    {competencia.id === competenciaAtualId && (
                      <span className="text-[9px] font-bold uppercase tracking-wide text-primary">
                        Atual
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
            {cartoesCompetencia.length === 0 && (
              <p className="col-span-full py-2 text-sm font-semibold uppercase text-muted-foreground">
                Carregando competências…
              </p>
            )}
          </div>
          {competenciaSelecionada && (
            <p className="sr-only" role="status">
              Competência selecionada: {MESES[(competenciaSelecionada.mes ?? 1) - 1]} de{" "}
              {competenciaSelecionada.ano}
            </p>
          )}
        </div>

        {/* UNIDADE */}
        <Popover open={unidadeAberta} onOpenChange={setUnidadeAberta}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={unidadeTravada}
              aria-label="Selecionar unidade"
              className={CLASSE_BLOCO}
            >
              <Building2 className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className={CLASSE_ROTULO_BLOCO}>Unidade</span>
                <span className={CLASSE_VALOR_BLOCO}>
                  {unidadeId === ALL_UNITS
                    ? "Todas as unidades"
                    : unidadeSelecionada?.nome ?? "Selecione a unidade"}
                </span>
                <span className="block truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {unidadeTravada
                    ? "Unidade vinculada ao seu perfil"
                    : unidadeId === ALL_UNITS
                      ? "Visão consolidada · somente conferência"
                      : totalProfissionaisUnidade != null
                        ? rotuloProfissionais(totalProfissionaisUnidade)
                        : "Toque para trocar"}
                </span>
              </span>
              {unidadeTravada ? (
                <Lock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className={CLASSE_PAINEL}>
            <BuscaPainel
              valor={buscaUnidade}
              onChange={setBuscaUnidade}
              placeholder="DIGITE PARA BUSCAR A UNIDADE"
              rotulo="Buscar unidade"
            />
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {podeTodasUnidades && !buscaUnidade && (
                <button
                  type="button"
                  onClick={() => selecionarUnidade(ALL_UNITS)}
                  aria-pressed={unidadeId === ALL_UNITS}
                  className={cn(
                    "mb-1 flex min-h-12 w-full items-center gap-2 rounded-xl border border-dashed border-primary/40 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    unidadeId === ALL_UNITS && "bg-primary/10 ring-1 ring-primary/40",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold uppercase text-foreground">
                      Todas as unidades
                    </span>
                    <span className="block text-[11px] font-semibold uppercase text-muted-foreground">
                      Visão consolidada · somente conferência
                    </span>
                  </span>
                  {unidadeId === ALL_UNITS && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
                </button>
              )}
              {secoesUnidades.map((secao) => (
                <div key={secao.titulo}>
                  <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    {secao.titulo}
                  </p>
                  {secao.itens.map((unidade) => {
                    const situacao = situacaoEnvioFolha(
                      folhasPorUnidade ? folhasPorUnidade.get(unidade.id) ?? [] : null,
                    );
                    const total = profissionaisPorUnidade?.get(unidade.id);
                    return (
                      <div
                        key={unidade.id}
                        className={cn(
                          "flex items-center gap-1 rounded-xl pr-1 transition-colors hover:bg-muted",
                          unidade.id === unidadeId && "bg-primary/10 ring-1 ring-primary/40",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => selecionarUnidade(unidade.id)}
                          aria-pressed={unidade.id === unidadeId}
                          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold uppercase text-foreground">
                              {unidade.nome}
                              {unidade.sigla ? ` (${unidade.sigla})` : ""}
                            </span>
                            {(total != null || situacao) && (
                              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                {total != null && (
                                  <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                                    {rotuloProfissionais(total)}
                                  </span>
                                )}
                                {situacao && <SituacaoChip label={situacao.label} tom={situacao.tom} />}
                              </span>
                            )}
                          </span>
                          {unidade.id === unidadeId && (
                            <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                          )}
                        </button>
                        <BotaoEstrela
                          favorito={preferencias.unidadesFavoritas.includes(unidade.id)}
                          rotulo={unidade.nome}
                          onAlternar={() =>
                            atualizar({
                              ...preferencias,
                              unidadesFavoritas: alternarFavorito(
                                preferencias.unidadesFavoritas,
                                unidade.id,
                              ),
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
              {secoesUnidades.length === 0 && (
                <p className="px-2 py-4 text-sm font-semibold uppercase text-muted-foreground">
                  Nenhuma unidade encontrada
                </p>
              )}
            </div>
          </PopoverContent>
        </Popover>

        {/* SETOR */}
        <Popover open={setorAberto} onOpenChange={setSetorAberto}>
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={setorIndisponivel || !unidadeReal}
              aria-label="Selecionar setor"
              className={CLASSE_BLOCO}
            >
              <Layers className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className={CLASSE_ROTULO_BLOCO}>Setor</span>
                <span className={CLASSE_VALOR_BLOCO}>{rotuloSetor}</span>
                {detalheSetor && (
                  <span className="block truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {detalheSetor}
                  </span>
                )}
              </span>
              <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className={CLASSE_PAINEL}>
            <BuscaPainel
              valor={buscaSetor}
              onChange={setBuscaSetor}
              placeholder="DIGITE PARA BUSCAR O SETOR"
              rotulo="Buscar setor"
            />
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {!buscaSetor && (
                <div className="space-y-1">
                  <button
                    type="button"
                    aria-pressed={todosSetores}
                    onClick={() => {
                      setSetorAberto(false);
                      onSetores([]);
                      definirRecolhida(true);
                    }}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-2 rounded-xl border border-dashed border-primary/40 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      todosSetores && "bg-primary/10 ring-1 ring-primary/40",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold uppercase text-foreground">
                        Todos os setores
                      </span>
                      <span className="block text-[11px] font-semibold uppercase text-muted-foreground">
                        Folha geral da unidade, incluindo quem não tem setor
                        {totalProfissionaisUnidade != null
                          ? ` · ${rotuloProfissionais(totalProfissionaisUnidade)}`
                          : ""}
                      </span>
                    </span>
                    {todosSetores && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    aria-pressed={semSetorAtivo}
                    onClick={() => {
                      setSetorAberto(false);
                      onSemSetor();
                      definirRecolhida(true);
                    }}
                    className={cn(
                      "flex min-h-12 w-full items-center gap-2 rounded-xl border border-dashed border-amber-500/50 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      semSetorAtivo && "bg-amber-500/10 ring-1 ring-amber-500/50",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold uppercase text-foreground">
                        Sem setor
                      </span>
                      <span className="block text-[11px] font-semibold uppercase text-muted-foreground">
                        Só quem está na unidade sem setor
                        {profissionaisSemSetor != null
                          ? ` · ${rotuloProfissionais(profissionaisSemSetor)}`
                          : ""}
                      </span>
                    </span>
                    {semSetorAtivo && <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                </div>
              )}
              {secoesSetores.map((secao) => (
                <div key={secao.titulo}>
                  <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    {secao.titulo}
                  </p>
                  {secao.itens.map((setor) => {
                    const selecionado = !semSetorAtivo && setoresSelecionados.includes(setor.id);
                    const situacao = situacaoEnvioFolha(
                      setor.status != null ? [setor.status] : null,
                    );
                    const total = contagemPorSetor?.get(setor.id);
                    return (
                      <div
                        key={setor.id}
                        className={cn(
                          "flex items-center gap-1 rounded-xl pr-1 transition-colors hover:bg-muted",
                          selecionado && "bg-primary/10 ring-1 ring-primary/40",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => alternarSetor(setor.id)}
                          aria-pressed={selecionado}
                          className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2",
                              selecionado
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-transparent",
                            )}
                          >
                            <Check className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold uppercase text-foreground">
                              {setor.nome}
                            </span>
                            {(total != null || situacao) && (
                              <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                {total != null && (
                                  <span className="text-[11px] font-semibold uppercase text-muted-foreground">
                                    {rotuloProfissionais(total)}
                                  </span>
                                )}
                                {situacao && <SituacaoChip label={situacao.label} tom={situacao.tom} />}
                              </span>
                            )}
                          </span>
                        </button>
                        <BotaoEstrela
                          favorito={setoresFavoritos.includes(setor.id)}
                          rotulo={setor.nome}
                          onAlternar={() => {
                            if (!unidadeReal) return;
                            atualizar({
                              ...preferencias,
                              setoresFavoritos: {
                                ...preferencias.setoresFavoritos,
                                [unidadeReal]: alternarFavorito(setoresFavoritos, setor.id),
                              },
                            });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              ))}
              {setores.length === 0 && (
                <p className="px-2 py-4 text-sm font-semibold uppercase text-muted-foreground">
                  Esta unidade não tem setores cadastrados — todos aparecem em Todos os setores
                  e em Sem setor.
                </p>
              )}
              {setores.length > 0 && secoesSetores.length === 0 && (
                <p className="px-2 py-4 text-sm font-semibold uppercase text-muted-foreground">
                  Nenhum setor encontrado
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setSetorAberto(false);
                // Concluir encerra a seleção: recolhe para liberar a grade.
                definirRecolhida(true);
              }}
              className="min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold uppercase tracking-wide text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Concluir
            </button>
          </PopoverContent>
        </Popover>
        {selecaoCompleta && (
          <button
            type="button"
            aria-label="Recolher barra de competência, unidade e setor"
            aria-expanded={true}
            aria-controls={`freq-contexto-${tipo}`}
            title="Recolher para liberar a grade"
            onClick={() => definirRecolhida(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1 rounded-2xl border border-border/70 bg-background px-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:w-auto lg:min-w-11 lg:flex-col lg:px-2"
          >
            <ChevronUp className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="lg:[writing-mode:vertical-rl]">Recolher</span>
          </button>
        )}
        {semSetorAtivo && !setorIndisponivel && (
          <p role="status" className="col-span-full px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Visualizando só profissionais sem setor — salvar e enviar continuam valendo para a
            folha geral da unidade.
          </p>
        )}
      </div>
      )}
    </section>
  );
}
