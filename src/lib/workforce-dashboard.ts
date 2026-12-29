import type { KpisForcaTrabalho } from "@/lib/kpis-forca-trabalho";

export type WorkforceCompetenciaLabelSource = {
  id: string;
  mes: number;
  ano: number;
};

/**
 * Produces the period label for the executive workforce dashboard.
 * Uses the selected lookup entry first and the active competence as a safe fallback.
 */
export function formatWorkforceCompetenciaLabel(
  competenciaId: string | null | undefined,
  competencias?: readonly WorkforceCompetenciaLabelSource[] | null,
  competenciaAtiva?: WorkforceCompetenciaLabelSource | null,
): string {
  if (!competenciaId) return "Não definida";

  const competencia =
    competencias?.find((item) => item.id === competenciaId) ??
    (competenciaAtiva?.id === competenciaId ? competenciaAtiva : undefined);

  if (!competencia) return "Competência selecionada";
  return `${String(competencia.mes).padStart(2, "0")}/${competencia.ano}`;
}

export type WorkforceDashboardIndicator = {
  key: "total" | "ativos" | "disponiveis" | "afastados";
  label: string;
  hint: string;
  value: number;
};

/** Apresenta o contrato institucional sem duplicar ou recalcular regras de situação. */
export function mapWorkforceDashboardIndicators(
  kpis: KpisForcaTrabalho,
): WorkforceDashboardIndicator[] {
  return [
    {
      key: "total",
      label: "Total de profissionais",
      hint: "Cadastros não excluídos no escopo atual",
      value: kpis.total,
    },
    {
      key: "ativos",
      label: "Ativos",
      hint: "Em exercício + férias + licença-prêmio",
      value: kpis.ativos,
    },
    {
      key: "disponiveis",
      label: "Disponível para escala",
      hint: "Somente profissionais em exercício pleno",
      value: kpis.disponiveis,
    },
    {
      key: "afastados",
      label: "Afastados",
      hint: "Afastamentos e licenças legais",
      value: kpis.afastados,
    },
  ];
}

export type WorkforceDistributionRow = {
  unidade_id: string | null;
  setor_id: string | null;
  unidades?:
    | { id?: string; nome?: string; sigla?: string | null }
    | { id?: string; nome?: string; sigla?: string | null }[]
    | null;
  setores?: { id?: string; nome?: string } | { id?: string; nome?: string }[] | null;
};

export type WorkforceDistributionItem = { id: string; label: string; total: number };
export type WorkforceDashboardDistributions = {
  totalProfissionaisComUnidade: number;
  porUnidade: WorkforceDistributionItem[];
  porSetor: WorkforceDistributionItem[];
  porVinculo: WorkforceDistributionItem[];
};

function firstRelation<T>(relation: T | T[] | null | undefined): T | undefined {
  if (Array.isArray(relation)) return relation[0] as T | undefined;
  return relation as T | undefined;
}

function sortDistribution(items: WorkforceDistributionItem[]): WorkforceDistributionItem[] {
  return items.sort((a, b) => {
    const aResidual = a.id === "__sem_setor__";
    const bResidual = b.id === "__sem_setor__";
    if (aResidual !== bResidual) return aResidual ? 1 : -1;
    return b.total - a.total || a.label.localeCompare(b.label, "pt-BR");
  });
}

/**
 * Usa os resultados já carregados pelo useAnalytics. Unidade/setor mostram
 * profissionais com unidade definida; vínculo reutiliza o resumo cadastral
 * no escopo autorizado, sem criar consulta ou regra paralela.
 */
export function buildWorkforceDashboardDistributions(
  rows: readonly WorkforceDistributionRow[],
  vinculoBreakdown: Record<string, number> | null | undefined,
): WorkforceDashboardDistributions {
  const unidades = new Map<string, WorkforceDistributionItem>();
  const setores = new Map<string, WorkforceDistributionItem>();

  for (const row of rows) {
    if (row.unidade_id) {
      const unidade = firstRelation(row.unidades);
      const id = unidade?.id ?? row.unidade_id;
      const label = unidade
        ? unidade.sigla ? `${unidade.sigla} — ${unidade.nome ?? "Unidade sem nome"}` : unidade.nome ?? "Unidade sem nome"
        : "Unidade sem identificação";
      const current = unidades.get(id);
      if (current) current.total += 1;
      else unidades.set(id, { id, label, total: 1 });
    }

    const setor = firstRelation(row.setores);
    const id = row.setor_id ?? "__sem_setor__";
    const label = row.setor_id ? setor?.nome ?? "Setor sem identificação" : "Sem setor";
    const current = setores.get(id);
    if (current) current.total += 1;
    else setores.set(id, { id, label, total: 1 });
  }

  const porVinculo = Object.entries(vinculoBreakdown ?? {}).flatMap(([label, raw]) => {
    const total = Number(raw);
    return Number.isFinite(total) && total > 0 ? [{ id: label, label, total }] : [];
  });

  return {
    totalProfissionaisComUnidade: rows.filter((row) => !!row.unidade_id).length,
    porUnidade: sortDistribution(Array.from(unidades.values())),
    porSetor: sortDistribution(Array.from(setores.values())),
    porVinculo: sortDistribution(porVinculo),
  };
}
