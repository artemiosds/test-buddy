import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Download, Lock } from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { KpiCard } from "@/components/shared/KpiCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { useRelatoriosGerenciaisContexto } from "@/hooks/use-relatorios-gerenciais-contexto";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { useCompetenciasLookup } from "@/hooks/use-lookups";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { useExportacaoRelatorio } from "@/hooks/use-exportacao-relatorio";
import { podeDadosSalariais } from "@/lib/relatorios-permissoes";
import { calcularFolha, parseFinanceiro } from "@/lib/folha-financeira";
import { parseNumeroPtBr } from "@/lib/numero-ptbr";
import { formatCompetencia } from "@/lib/formatters";
import { caixaAlta } from "@/lib/caixa-alta";
import {
  MAPA_MACRO_SETORES,
  ROTULO_CLASSE,
  CLASSES_DETALHADAS,
  agregarPlanilhaGeral,
  classeVinculoDe,
  dadosDeSnapshot,
  extrairParametrosFinanceiros,
  financeiroDeSnapshot,
  folhaSetoresMensal,
  mapaDeLinhas,
  montarSnapshotPlanilha,
  parseCompetenciaTexto,
  pisoMensal,
  reconciliarPiso,
  rotuloMacro,
  setorFolhaDe,
  valoresSalariaisPorFuncao,
  type HistoricoModelo,
  type LinhaPisoCompetencia,
  type LinhaPisoPlanilha,
  type MacroSetor,
  type ParametrosFinanceiros,
  type ProfissionalPlanilha,
  type ResumoSnapshotFolha,
  type ValorFolhaCalculado,
} from "@/lib/planilha-geral-servidores";
import { exportarPlanilhaGeralServidoresXlsx } from "@/lib/planilha-geral-servidores-export";
import {
  BotaoCompararMesAnterior,
  PainelComparativoMesAnterior,
} from "@/components/relatorios/comparativo-mes-anterior";
import { compararLinhas, type LinhaComparativoRelatorio } from "@/lib/comparativo-relatorios";
import { compararPresencas } from "@/lib/comparativo-frequencias";
import { useComparativoFrequencias } from "@/lib/comparativo-frequencias-busca";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/planilha-geral-servidores")({
  component: PlanilhaGeralServidores,
});

/**
 * Tabelas/RPC novas do fechamento (migration 20261229100000) ainda não estão
 * nos tipos gerados do Supabase; acesso por cast controlado até regenerar.
 */
type DbSolto = {
  from: (tabela: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};
const dbSolto = supabase as unknown as DbSolto;

type ProfRow = {
  id: string;
  nome_completo: string;
  status: string | null;
  cargo_id: string | null;
  funcao_id: string | null;
  vinculo_id: string | null;
  unidade_id: string | null;
  setor_id: string | null;
  situacao_data_inicio: string | null;
  situacao_data_fim: string | null;
  salario_base?: number | null;
  salario_bruto?: number | null;
  salario_liquido?: number | null;
  horas_extras?: number | null;
  adicional_noturno?: number | null;
  gratificacao_incentivo?: number | null;
};

type FechamentoRow = {
  id: string;
  competencia_id: string | null;
  ano: number;
  mes: number;
  versao: number;
  origem: string;
  dados_quantitativo: Record<string, unknown>;
  totais: Record<string, unknown>;
  hash: string;
  fechado_por_nome: string | null;
  fechado_em: string;
};

const moeda = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function buscarTudo<T>(
  montar: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const linhas: T[] = [];
  const passo = 1000;
  for (let inicio = 0; ; inicio += passo) {
    const { data, error } = await montar(inicio, inicio + passo - 1);
    if (error) throw error;
    const lote = data ?? [];
    linhas.push(...lote);
    if (lote.length < passo) break;
  }
  return linhas;
}

function PlanilhaGeralServidores() {
  const contexto = useRelatoriosGerenciaisContexto();
  const unidadeScope = useUnitScope();
  const { data: competencias } = useCompetenciasLookup();
  const { data: me } = useCurrentUser();
  const { has } = usePermissions();
  const queryClient = useQueryClient();
  const podeSalarial = podeDadosSalariais({ isMaster: !!me?.is_master, has });
  const podeFechar = !!me?.is_master || has("competencia.encerrar");
  const podeEditarMapa = !!me?.is_master || has("configuracao.editar");
  const { canExport, tituloSemPermissao, guardExportacao } = useExportacaoRelatorio();
  const [comparativoAtivo, setComparativoAtivo] = useState(false);
  const [versaoSelecionada, setVersaoSelecionada] = useState<number | null>(null);
  const [confirmandoFechamento, setConfirmandoFechamento] = useState(false);
  const [macroEditando, setMacroEditando] = useState<string>("");
  const [macroSetoresTexto, setMacroSetoresTexto] = useState("");
  const [macroUnidadesTexto, setMacroUnidadesTexto] = useState("");
  const [macroObservacao, setMacroObservacao] = useState("");

  const competenciaSelecionada = competencias?.find((c) => c.id === contexto.competenciaId) ?? null;
  const ano = competenciaSelecionada?.ano ?? competencias?.[0]?.ano ?? new Date().getFullYear();
  const competenciaLabel = competenciaSelecionada
    ? formatCompetencia(competenciaSelecionada.mes, competenciaSelecionada.ano, "num")
    : `ano ${ano} (competência não selecionada)`;

  const unidadesFiltro = contexto.unidadeId
    ? [contexto.unidadeId]
    : unidadeScope.isGlobal
      ? null
      : unidadeScope.unidadesPermitidas;
  const escopoSecretariaToda = unidadesFiltro === null;

  const comparativo = useComparativoFrequencias({
    ativo: comparativoAtivo,
    competencias,
    competenciaIdSelecionada: contexto.competenciaId,
    unidadesFiltro,
  });

  const query = useQuery({
    queryKey: ["planilha-geral-servidores-v2", unidadesFiltro?.join(",") ?? "todas", podeSalarial, ano],
    enabled: !unidadeScope.isLoading && (unidadesFiltro === null || unidadesFiltro.length > 0),
    queryFn: async () => {
      const camposBase =
        "id, nome_completo, status, cargo_id, funcao_id, vinculo_id, unidade_id, setor_id, situacao_data_inicio, situacao_data_fim";
      const campos = podeSalarial
        ? `${camposBase}, salario_base, salario_bruto, salario_liquido, horas_extras, adicional_noturno, gratificacao_incentivo, atuacao_esf`
        : camposBase;
      const [profs, cargos, funcoes, vinculos, unidades, setores, macroRows] = await Promise.all([
        buscarTudo<ProfRow>((inicio, fim) => {
          let q = supabase.from("profissionais").select(campos).is("deleted_at", null);
          if (unidadesFiltro) q = q.in("unidade_id", unidadesFiltro);
          return q.order("id").range(inicio, fim) as unknown as PromiseLike<{ data: ProfRow[] | null; error: unknown }>;
        }),
        supabase.from("cargos").select("id, nome, nivel, carga_horaria_semanal"),
        supabase.from("funcoes").select("id, nome"),
        supabase.from("vinculos").select("id, nome, natureza"),
        supabase.from("unidades").select("id, nome").is("deleted_at", null),
        supabase.from("setores").select("id, nome").is("deleted_at", null),
        // Cadastro editável de macro-setores; sem a tabela, cai no mapa padrão.
        dbSolto
          .from("planilha_geral_macro_setores")
          .select("codigo, rotulo, ordem, setores, unidades, unidade_exata, observacao, ativo")
          .order("ordem")
          .then((r: { data: unknown; error: unknown }) => (r.error ? [] : ((r.data ?? []) as Array<Record<string, unknown>>)))
          .catch(() => [] as Array<Record<string, unknown>>),
      ]);
      for (const res of [cargos, funcoes, vinculos, unidades, setores]) {
        if (res.error) throw res.error;
      }
      const nomeCargo = new Map((cargos.data ?? []).map((c) => [c.id, c.nome]));
      const nomeFuncao = new Map((funcoes.data ?? []).map((f) => [f.id, f.nome]));
      const vinculoPorId = new Map((vinculos.data ?? []).map((v) => [v.id, v]));
      const nomeUnidade = new Map((unidades.data ?? []).map((u) => [u.id, u.nome]));
      const nomeSetor = new Map((setores.data ?? []).map((s) => [s.id, s.nome]));
      const mapa: MacroSetor[] = mapaDeLinhas(macroRows as Array<Record<string, unknown>>);
      const mapaDoBanco = Array.isArray(macroRows) && macroRows.length > 0;

      const profissionais: ProfissionalPlanilha[] = profs.map((p) => {
        const vinculo = p.vinculo_id ? vinculoPorId.get(p.vinculo_id) : undefined;
        return {
          id: p.id,
          nome: p.nome_completo,
          cargo: p.cargo_id ? (nomeCargo.get(p.cargo_id) ?? null) : null,
          funcao: p.funcao_id ? (nomeFuncao.get(p.funcao_id) ?? null) : null,
          unidade: p.unidade_id ? (nomeUnidade.get(p.unidade_id) ?? null) : null,
          setor: p.setor_id ? (nomeSetor.get(p.setor_id) ?? null) : null,
          vinculoNome: vinculo?.nome ?? null,
          vinculoNatureza: vinculo?.natureza ?? null,
          status: p.status,
          situacaoInicio: p.situacao_data_inicio,
          situacaoFim: p.situacao_data_fim,
          salarioBase: p.salario_base ?? null,
          salarioBruto: p.salario_bruto ?? null,
          salarioLiquido: p.salario_liquido ?? null,
          horasExtras: p.horas_extras ?? null,
          adicionalNoturno: p.adicional_noturno ?? null,
          gratificacao: p.gratificacao_incentivo ?? null,
        };
      });

      // Fechamentos do ano (quantitativo) + histórico importado.
      const fechamentosRes = await dbSolto
        .from("planilha_geral_fechamentos")
        .select("id, competencia_id, ano, mes, versao, origem, dados_quantitativo, totais, hash, fechado_por_nome, fechado_em")
        .eq("ano", ano)
        .order("mes")
        .order("versao")
        .then((r: { data: unknown; error: unknown }) => r)
        .catch(() => ({ data: [], error: null }));
      const fechamentos = (fechamentosRes.error ? [] : ((fechamentosRes.data ?? []) as FechamentoRow[]));

      let piso: LinhaPisoPlanilha[] = [];
      let pisoCompetencia: LinhaPisoCompetencia[] = [];
      let snapshots: ResumoSnapshotFolha[] = [];
      let parametros: ParametrosFinanceiros | null = null;
      let financeiroFechamentos = new Map<string, Record<string, unknown>>();
      let folhaCalculada: ValorFolhaCalculado = {};
      if (podeSalarial) {
        const classePorProf = new Map(
          profissionais.map((p) => [p.id, classeVinculoDe(p.vinculoNatureza, p.vinculoNome)]),
        );
        const funcaoPorProf = new Map(profissionais.map((p) => [p.id, p.funcao]));
        const pisoRows = await buscarTudo<Record<string, unknown>>((inicio, fim) =>
          supabase
            .from("piso_enfermagem")
            .select(
              "competencia, cargo, profissional_id, insalubridade, gratificacao, hora_extra_50, hora_extra_100, " +
                "adicional_noturno, plantao, sobreaviso, auxilio_transporte, piso_complementacao, inss, irrf, valor_liquido, valor_final",
            )
            .order("id")
            .range(inicio, fim) as unknown as PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>,
        );
        const num = (v: unknown) => (typeof v === "number" ? v : v == null ? null : Number(v) || null);
        piso = pisoRows
          .filter((r) => !unidadesFiltro || classePorProf.has(String(r.profissional_id)))
          .map((r) => ({
            competencia: String(r.competencia ?? ""),
            cargo: (r.cargo as string | null) ?? null,
            funcao: funcaoPorProf.get(String(r.profissional_id)) ?? null,
            profissionalId: r.profissional_id ? String(r.profissional_id) : null,
            classe: classePorProf.get(String(r.profissional_id)) ?? "prestador",
            salarioBase: null,
            insalubridade: num(r.insalubridade),
            gratificacao: num(r.gratificacao),
            horaExtra50: num(r.hora_extra_50),
            horaExtra100: num(r.hora_extra_100),
            adicionalNoturno: num(r.adicional_noturno),
            plantaoSobreaviso:
              num(r.plantao) == null && num(r.sobreaviso) == null
                ? null
                : (num(r.plantao) ?? 0) + (num(r.sobreaviso) ?? 0),
            auxilioTransporte: num(r.auxilio_transporte),
            pisoComplementacao: num(r.piso_complementacao),
            inss: num(r.inss),
            irrf: num(r.irrf),
            valorLiquido: num(r.valor_liquido),
            valorFinal: num(r.valor_final),
          }));

        // Segunda fonte do Piso (reconciliação). Sem policy aplicada ainda,
        // o RLS devolve vazio — a reconciliação sinaliza a lacuna.
        const cpRows = await buscarTudo<Record<string, unknown>>((inicio, fim) =>
          dbSolto
            .from("piso_competencia_profissional")
            .select("competencia, profissional_id, categoria, complementacao, valor_liquido, total_proventos, origem_piso, origem_fopag, divergencia")
            .order("id")
            .range(inicio, fim) as PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>,
        ).catch(() => [] as Array<Record<string, unknown>>);
        pisoCompetencia = cpRows
          .filter((r) => !unidadesFiltro || classePorProf.has(String(r.profissional_id)))
          .map((r) => ({
            competencia: String(r.competencia ?? ""),
            profissionalId: r.profissional_id ? String(r.profissional_id) : null,
            categoria: (r.categoria as string | null) ?? null,
            complementacao: num(r.complementacao),
            valorLiquido: num(r.valor_liquido),
            totalProventos: num(r.total_proventos),
            origemPiso: !!r.origem_piso,
            origemFopag: !!r.origem_fopag,
            divergencia: !!r.divergencia,
          }));

        const folhaRows = await buscarTudo<Record<string, unknown>>((inicio, fim) => {
          let q = supabase
            .from("folha_financeira_snapshots")
            .select("tipo, competencia_id, unidade_id, setor_id, salarios")
            .eq("ativo", true);
          if (unidadesFiltro) q = q.in("unidade_id", unidadesFiltro);
          return q.order("id").range(inicio, fim) as unknown as PromiseLike<{
            data: Record<string, unknown>[] | null;
            error: unknown;
          }>;
        });
        const compPorId = new Map((competencias ?? []).map((c) => [c.id, c]));
        const agrupado = new Map<string, ResumoSnapshotFolha & { profs: Set<string> }>();
        for (const row of folhaRows) {
          const comp = compPorId.get(String(row.competencia_id));
          if (!comp) continue;
          const unidadeNome = row.unidade_id ? (nomeUnidade.get(String(row.unidade_id)) ?? null) : null;
          const setorNome = row.setor_id ? (nomeSetor.get(String(row.setor_id)) ?? null) : null;
          const chave = `${comp.ano}-${comp.mes}-${String(row.tipo)}-${unidadeNome ?? ""}-${setorNome ?? ""}`;
          const atual =
            agrupado.get(chave) ??
            {
              ano: comp.ano, mes: comp.mes, tipo: String(row.tipo),
              unidade: unidadeNome, setor: setorNome,
              snapshots: 0, profissionais: 0, profs: new Set<string>(),
            };
          atual.snapshots += 1;
          const salarios = row.salarios as Record<string, unknown> | null;
          if (salarios && typeof salarios === "object") {
            for (const profId of Object.keys(salarios)) atual.profs.add(profId);
          }
          agrupado.set(chave, atual);
        }
        snapshots = [...agrupado.values()].map(({ profs: ids, ...resto }) => ({
          ...resto,
          profissionais: ids.size,
        }));

        // Parâmetros gravados: snapshot mais recente (extras/faixas).
        const paramRes = await supabase
          .from("folha_financeira_snapshots")
          .select("parametros, created_at")
          .order("created_at", { ascending: false })
          .limit(1);
        if (!paramRes.error && paramRes.data?.[0]?.parametros) {
          parametros = extrairParametrosFinanceiros(
            paramRes.data[0].parametros as Record<string, unknown>,
          );
        }


        // VALOR FOLHA calculado: frequências APROVADAS do ano × motor da
        // Folha Financeira configurada. Era a lacuna de ago/2026 em diante:
        // a geração só lia histórico jan–abr e presença de snapshots, nunca
        // calculava bruto/líquido das linhas aprovadas.
        try {
          const configRes = await supabase
            .from("municipio_config")
            .select("parametros")
            .is("deleted_at", null)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          const paramsCalc = parseFinanceiro(
            ((configRes.data?.parametros ?? {}) as Record<string, unknown>).financeiro,
          );
          paramsCalc.nivelPorCargo = Object.fromEntries(
            (cargos.data ?? []).map((c: any) => [c.id, c.nivel ?? null]),
          );
          const cargaCargo = new Map((cargos.data ?? []).map((c: any) => [c.id, c.carga_horaria_semanal ?? null]));
          const profPorId = new Map(profs.map((x: any) => [x.id, x]));
          const compAno = new Map(
            (competencias ?? []).filter((c) => c.ano === ano).map((c) => [c.id, c]),
          );
          type LinhaCalc = {
            mes: number; tipo: "efetivos" | "contratados"; profissionalId: string;
            unidade: string | null; setor: string | null; atualizadoEm: string;
            entrada: Parameters<typeof calcularFolha>[0];
          };
          const linhasCalc = new Map<string, LinhaCalc>();
          const registrar = (l: LinhaCalc) => {
            const chave = `${l.tipo}|${l.mes}|${l.profissionalId}`;
            const anterior = linhasCalc.get(chave);
            // Espelho geral × setor: uma linha por profissional/mês/tipo,
            // a mais recente — nunca somar o mesmo profissional duas vezes.
            if (!anterior || l.atualizadoEm >= anterior.atualizadoEm) linhasCalc.set(chave, l);
          };
          const entradaBase = (profId: string, cargoLinha: string | null, tipo: "efetivos" | "contratados") => {
            const prof: any = profPorId.get(profId);
            const cargoId = cargoLinha ?? prof?.cargo_id ?? null;
            const sal = parseNumeroPtBr(prof?.salario_base);
            return {
              tipo, cargo_id: cargoId,
              salario_proprio: sal > 0 ? sal : null,
              carga_cargo: cargoId ? (cargaCargo.get(cargoId) ?? null) : null,
              vinculo_nome: prof?.vinculo_id ? (vinculoPorId.get(prof.vinculo_id)?.nome ?? null) : null,
              esf: !!prof?.atuacao_esf,
            };
          };
          const n = (v: unknown) => parseNumeroPtBr(v);

          const cabecalhos = await buscarTudo<Record<string, any>>((inicio, fim) =>
            supabase
              .from("frequencias")
              .select("id, tipo, status, setor_id, competencia_unidade:competencia_unidades!inner(competencia_id, unidade_id)")
              .in("status", ["aprovada", "arquivada"] as any)
              .is("deleted_at", null)
              .order("id")
              .range(inicio, fim) as unknown as PromiseLike<{ data: Record<string, any>[] | null; error: unknown }>,
          );
          const cabecalhoPorId = new Map<string, Record<string, any>>();
          for (const cab of cabecalhos) {
            const cu = cab.competencia_unidade;
            const comp = cu ? compAno.get(String(cu.competencia_id)) : undefined;
            if (!comp) continue;
            if (unidadesFiltro && !unidadesFiltro.includes(String(cu.unidade_id))) continue;
            cabecalhoPorId.set(String(cab.id), { ...cab, mes: comp.mes, unidade_id: cu.unidade_id });
          }
          const idsFolhas = [...cabecalhoPorId.keys()];
          for (let i = 0; i < idsFolhas.length; i += 150) {
            const lote = idsFolhas.slice(i, i + 150);
            const linhasEf = await buscarTudo<Record<string, any>>((inicio, fim) =>
              supabase
                .from("frequencia_profissional")
                .select("frequencia_id, profissional_id, cargo_id, updated_at, dias_trabalhados, faltas_justificadas, faltas_injustificadas, he_50, he_100, plantoes_extras, sobreaviso, atestado, adicional_noturno, incentivo")
                .in("frequencia_id", lote)
                .is("deleted_at", null)
                .order("id")
                .range(inicio, fim) as unknown as PromiseLike<{ data: Record<string, any>[] | null; error: unknown }>,
            );
            for (const r of linhasEf) {
              const cab = cabecalhoPorId.get(String(r.frequencia_id));
              if (!cab || !r.profissional_id) continue;
              const tipo = cab.tipo === "contratados" ? "contratados" : "efetivos";
              registrar({
                mes: cab.mes, tipo, profissionalId: String(r.profissional_id),
                unidade: cab.unidade_id ? (nomeUnidade.get(String(cab.unidade_id)) ?? null) : null,
                setor: cab.setor_id ? (nomeSetor.get(String(cab.setor_id)) ?? null) : null,
                atualizadoEm: String(r.updated_at ?? ""),
                entrada: {
                  ...entradaBase(String(r.profissional_id), r.cargo_id ?? null, tipo),
                  diasTrabalhados: n(r.dias_trabalhados),
                  faltasJustificadas: n(r.faltas_justificadas),
                  faltasInjustificadas: n(r.faltas_injustificadas),
                  atestado: n(r.atestado), he50: n(r.he_50), he100: n(r.he_100),
                  adn: n(r.adicional_noturno), plantoes: n(r.plantoes_extras),
                  sobreaviso: n(r.sobreaviso), incentivo: n(r.incentivo),
                },
              });
            }
          }
          if (compAno.size) {
            const linhasCt = await buscarTudo<Record<string, any>>((inicio, fim) => {
              let q = supabase
                .from("frequencias_contratados")
                .select("competencia_id, unidade_id, profissional_id, updated_at, dias_trabalhados, dias_falta, he_50, he_100, plantoes, sobreaviso, atestado, adn, incentivo")
                .in("competencia_id", [...compAno.keys()])
                .in("status", ["aprovada", "arquivada"] as any)
                .is("deleted_at", null);
              if (unidadesFiltro) q = q.in("unidade_id", unidadesFiltro);
              return q.order("id").range(inicio, fim) as unknown as PromiseLike<{ data: Record<string, any>[] | null; error: unknown }>;
            });
            for (const r of linhasCt) {
              const comp = compAno.get(String(r.competencia_id));
              if (!comp || !r.profissional_id) continue;
              const prof: any = profPorId.get(String(r.profissional_id));
              registrar({
                mes: comp.mes, tipo: "contratados", profissionalId: String(r.profissional_id),
                unidade: r.unidade_id ? (nomeUnidade.get(String(r.unidade_id)) ?? null) : null,
                setor: prof?.setor_id ? (nomeSetor.get(String(prof.setor_id)) ?? null) : null,
                atualizadoEm: String(r.updated_at ?? ""),
                entrada: {
                  ...entradaBase(String(r.profissional_id), null, "contratados"),
                  diasTrabalhados: n(r.dias_trabalhados),
                  faltasJustificadas: 0, faltasInjustificadas: n(r.dias_falta),
                  atestado: n(r.atestado), he50: n(r.he_50), he100: n(r.he_100),
                  adn: n(r.adn), plantoes: n(r.plantoes),
                  sobreaviso: n(r.sobreaviso), incentivo: n(r.incentivo),
                },
              });
            }
          }
          const acumulado = new Map<string, any>();
          for (const l of linhasCalc.values()) {
            const resultado = calcularFolha(l.entrada, paramsCalc);
            const setor = setorFolhaDe(l.unidade, l.setor);
            const chave = `${l.mes}|${setor}`;
            const atual = acumulado.get(chave) ?? {
              mes: l.mes, setor,
              prestadoresBruto: null, prestadoresLiquido: null,
              fopagBruto: null, fopagLiquido: null,
              profissionaisPrestadores: 0, profissionaisFopag: 0, semBase: 0,
            };
            if (resultado.origemBase === "sem_base") atual.semBase += 1;
            if (l.tipo === "contratados") {
              atual.prestadoresBruto = (atual.prestadoresBruto ?? 0) + resultado.bruto;
              atual.prestadoresLiquido = (atual.prestadoresLiquido ?? 0) + resultado.liquido;
              atual.profissionaisPrestadores += 1;
            } else {
              atual.fopagBruto = (atual.fopagBruto ?? 0) + resultado.bruto;
              atual.fopagLiquido = (atual.fopagLiquido ?? 0) + resultado.liquido;
              atual.profissionaisFopag += 1;
            }
            acumulado.set(chave, atual);
          }
          for (const a of acumulado.values()) {
            const mesCalc = (folhaCalculada[a.mes] ??= { setores: [], semBaseCalculo: 0 });
            mesCalc.semBaseCalculo += a.semBase;
            const { mes: _mes, semBase: _sb, ...setorCalc } = a;
            mesCalc.setores.push(setorCalc);
          }
        } catch {
          // Sem cálculo, VALOR FOLHA volta à lacuna sinalizada — nunca quebra a tela.
          folhaCalculada = {};
        }

        if (fechamentos.length) {
          const finRes = await dbSolto
            .from("planilha_geral_fechamento_financeiro")
            .select("fechamento_id, dados_financeiro")
            .in("fechamento_id", fechamentos.map((f) => f.id))
            .then((r: { data: unknown; error: unknown }) => r)
            .catch(() => ({ data: [], error: null }));
          if (!finRes.error) {
            financeiroFechamentos = new Map(
              ((finRes.data ?? []) as Array<Record<string, unknown>>).map((r) => [
                String(r.fechamento_id),
                r.dados_financeiro as Record<string, unknown>,
              ]),
            );
          }
        }
      }

      return {
        profissionais, piso, pisoCompetencia, snapshots, parametros, folhaCalculada,
        mapa, mapaDoBanco, fechamentos, financeiroFechamentos,
      };
    },
  });

  const mapaAtual = query.data?.mapa ?? MAPA_MACRO_SETORES;
  const dadosRetrato = useMemo(
    () => (query.data ? agregarPlanilhaGeral(query.data.profissionais, mapaAtual) : null),
    [query.data, mapaAtual],
  );

  // Histórico jan–abr importado do modelo (fechamentos historico_importado).
  const historico = useMemo<HistoricoModelo | null>(() => {
    if (!query.data || !podeSalarial) return null;
    const hist: HistoricoModelo = {};
    for (const f of query.data.fechamentos) {
      if (f.origem !== "historico_importado") continue;
      const fin = query.data.financeiroFechamentos.get(f.id);
      const folhaMes = fin?.folhaMes as HistoricoModelo[number] | undefined;
      const pisoMes = fin?.pisoMes as HistoricoModelo[number]["piso"] | undefined;
      if (folhaMes && pisoMes) hist[f.mes] = { ...folhaMes, piso: pisoMes };
    }
    return Object.keys(hist).length ? hist : null;
  }, [query.data, podeSalarial]);

  // Fechamento da competência selecionada (versão escolhida ou a mais recente).
  const fechamentosCompetencia = useMemo(() => {
    if (!query.data || !competenciaSelecionada) return [];
    return query.data.fechamentos
      .filter(
        (f) =>
          f.origem === "fechamento" &&
          f.ano === competenciaSelecionada.ano &&
          f.mes === competenciaSelecionada.mes,
      )
      .sort((a, b) => b.versao - a.versao);
  }, [query.data, competenciaSelecionada]);

  const fechamentoUsado = useMemo(() => {
    if (!fechamentosCompetencia.length) return null;
    return (
      fechamentosCompetencia.find((f) => f.versao === versaoSelecionada) ??
      fechamentosCompetencia[0]
    );
  }, [fechamentosCompetencia, versaoSelecionada]);

  const snapshot = useMemo(
    () => (fechamentoUsado ? dadosDeSnapshot(fechamentoUsado.dados_quantitativo) : null),
    [fechamentoUsado],
  );
  const snapshotFinanceiro = useMemo(
    () =>
      fechamentoUsado && podeSalarial
        ? financeiroDeSnapshot(query.data?.financeiroFechamentos.get(fechamentoUsado.id))
        : null,
    [fechamentoUsado, podeSalarial, query.data],
  );

  // Com snapshot, a competência reproduz o fechamento; sem, retrato atual.
  const dados = snapshot?.dados ?? dadosRetrato;
  const mapaExibido = snapshot?.mapa ?? mapaAtual;

  const fonteInfo = fechamentoUsado
    ? `FECHAMENTO DA COMPETÊNCIA ${competenciaLabel} — versão ${fechamentoUsado.versao}, ` +
      `fechado em ${new Date(fechamentoUsado.fechado_em).toLocaleString("pt-BR")} por ` +
      `${caixaAlta(fechamentoUsado.fechado_por_nome) || "—"} (hash ${fechamentoUsado.hash.slice(0, 12)}…). ` +
      `Os números são os do fechamento, não os do cadastro de hoje.`
    : competenciaSelecionada
      ? `RETRATO ATUAL DO CADASTRO — a competência ${competenciaLabel} ainda não tem fechamento da Planilha Geral; ` +
        `corrigir o cadastro muda estes números retroativamente. Feche a competência para congelar o mês.`
      : "RETRATO ATUAL DO CADASTRO — nenhuma competência selecionada; selecione e feche a competência para congelar o mês.";

  const pisoDoAnoCalculado = useMemo(
    () => (query.data && podeSalarial ? pisoMensal(query.data.piso, ano, historico) : []),
    [query.data, podeSalarial, ano, historico],
  );
  const folhaDoAnoCalculada = useMemo(
    () =>
      query.data && podeSalarial
        ? folhaSetoresMensal(ano, competencias ?? [], query.data.snapshots, pisoDoAnoCalculado, historico, query.data.folhaCalculada)
        : [],
    [query.data, podeSalarial, ano, competencias, pisoDoAnoCalculado, historico],
  );
  const reconciliacaoCalculada = useMemo(
    () =>
      query.data && podeSalarial
        ? reconciliarPiso(query.data.piso, query.data.pisoCompetencia, ano)
        : [],
    [query.data, podeSalarial, ano],
  );
  const { valoresCalculados, pisoCompetenciaUsada } = useMemo(() => {
    if (!query.data || !podeSalarial) return { valoresCalculados: [], pisoCompetenciaUsada: null as string | null };
    const doAno = query.data.piso.filter((l) => parseCompetenciaTexto(l.competencia)?.ano === ano);
    const daSelecionada = competenciaSelecionada
      ? doAno.filter((l) => parseCompetenciaTexto(l.competencia)?.mes === competenciaSelecionada.mes)
      : [];
    const usadas = daSelecionada.length ? daSelecionada : doAno;
    const meses = [...new Set(usadas.map((l) => parseCompetenciaTexto(l.competencia)?.mes))].filter(Boolean);
    return {
      valoresCalculados: valoresSalariaisPorFuncao(query.data.profissionais, usadas),
      pisoCompetenciaUsada: usadas.length
        ? daSelecionada.length
          ? competenciaLabel
          : `meses ${meses.join(", ")}/${ano} (competência selecionada sem linhas do Piso)`
        : null,
    };
  }, [query.data, podeSalarial, ano, competenciaSelecionada, competenciaLabel]);

  const valores = snapshotFinanceiro?.valores.length ? snapshotFinanceiro.valores : valoresCalculados;
  const folhaDoAno = snapshotFinanceiro?.folha.length ? snapshotFinanceiro.folha : folhaDoAnoCalculada;
  const pisoDoAno = snapshotFinanceiro?.piso.length ? snapshotFinanceiro.piso : pisoDoAnoCalculado;
  const reconciliacao = snapshotFinanceiro?.reconciliacao.length
    ? snapshotFinanceiro.reconciliacao
    : reconciliacaoCalculada;
  const parametros = snapshotFinanceiro?.parametros ?? query.data?.parametros ?? null;

  const fecharMutation = useMutation({
    mutationFn: async () => {
      if (!competenciaSelecionada || !dadosRetrato || !query.data) {
        throw new Error("Selecione a competência e aguarde os dados carregarem.");
      }
      if (!escopoSecretariaToda) {
        throw new Error("O fechamento oficial é da secretaria toda: limpe o filtro de unidade.");
      }
      const payload = montarSnapshotPlanilha({
        dados: dadosRetrato,
        mapa: mapaAtual,
        valores: podeSalarial ? valoresCalculados : null,
        folha: podeSalarial ? folhaDoAnoCalculada : null,
        piso: podeSalarial ? pisoDoAnoCalculado : null,
        reconciliacao: podeSalarial ? reconciliacaoCalculada : null,
        parametros: podeSalarial ? query.data.parametros : null,
        competencia: { ano: competenciaSelecionada.ano, mes: competenciaSelecionada.mes },
        geradoEm: new Date().toISOString(),
      });
      const { data, error } = await dbSolto.rpc("planilha_geral_fechar_competencia", {
        p_competencia_id: competenciaSelecionada.id,
        p_dados_quantitativo: payload.quantitativo,
        p_dados_financeiro: payload.financeiro,
        p_totais: payload.totais,
      });
      if (error) throw error;
      return data as FechamentoRow;
    },
    onSuccess: (row) => {
      setConfirmandoFechamento(false);
      setVersaoSelecionada(row?.versao ?? null);
      toast.success(
        `Competência ${competenciaLabel} fechada na Planilha Geral (versão ${row?.versao ?? "nova"}). ` +
          "O snapshot é imutável; fechar de novo gera nova versão.",
      );
      queryClient.invalidateQueries({ queryKey: ["planilha-geral-servidores-v2"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Não foi possível fechar a competência.");
    },
  });

  const salvarMapaMutation = useMutation({
    mutationFn: async () => {
      const codigo = macroEditando;
      if (!codigo) throw new Error("Selecione o macro-setor.");
      const lista = (texto: string) =>
        texto.split("\n").map((x) => caixaAlta(x)).filter(Boolean);
      const { error } = await dbSolto
        .from("planilha_geral_macro_setores")
        .update({
          setores: lista(macroSetoresTexto),
          unidades: lista(macroUnidadesTexto),
          observacao: macroObservacao,
          updated_at: new Date().toISOString(),
          updated_by: me?.id ?? null,
        })
        .eq("codigo", codigo);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Mapa de macro-setores atualizado. Fechamentos antigos não mudam.");
      queryClient.invalidateQueries({ queryKey: ["planilha-geral-servidores-v2"] });
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar o mapa.");
    },
  });

  useEffect(() => {
    const macro = mapaAtual.find((m) => m.codigo === macroEditando);
    if (macro) {
      setMacroSetoresTexto(macro.setores.join("\n"));
      setMacroUnidadesTexto(macro.unidades.join("\n"));
      setMacroObservacao(macro.observacao);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [macroEditando]);

  const comparativoDados = useMemo(() => {
    if (!comparativoAtivo || !dados || !comparativo.query.data) return null;
    const presencas = compararPresencas(
      comparativo.query.data.atuais,
      comparativo.query.data.anteriores,
    );
    const linhas: LinhaComparativoRelatorio[] = [
      { rotulo: fechamentoUsado ? "Ativos no quadro (fechamento)" : "Ativos no quadro (cadastro atual)", atual: dados.ativos.total, anterior: null },
      { rotulo: fechamentoUsado ? "Afastados (fechamento)" : "Afastados (cadastro atual)", atual: dados.afastados.total, anterior: null },
      { rotulo: "Total da secretaria", atual: dados.totalSecretaria, anterior: null },
      { rotulo: "Médicos (incl. PMM)", atual: dados.medicos.total, anterior: null },
      { rotulo: "PMM", atual: dados.medicos.pmm, anterior: null },
    ];
    const avisos: string[] = [
      fechamentoUsado
        ? "Quantitativo do fechamento da competência selecionada. A comparação real é a presença nas folhas de frequência das duas competências, no mesmo escopo."
        : "Quantitativo é o retrato de hoje, sem fechamento da competência. A comparação real é a presença nas folhas de frequência das duas competências, no mesmo escopo.",
    ];
    if (!comparativo.anterior) {
      avisos.push("A competência do mês anterior não existe no sistema: presença sem base.");
    }
    if (podeSalarial && query.data && comparativo.atual) {
      const pisoAtual = pisoMensal(query.data.piso, comparativo.atual.ano).find(
        (l) => l.mes === comparativo.atual!.mes,
      );
      const pisoAnterior = comparativo.anterior
        ? pisoMensal(query.data.piso, comparativo.anterior.ano).find(
            (l) => l.mes === comparativo.anterior!.mes,
          )
        : undefined;
      if (pisoAtual && pisoAtual.qtd > 0) {
        linhas.push(
          {
            rotulo: "Piso — valor final geral",
            atual: pisoAtual.geral ?? 0,
            anterior: pisoAnterior && pisoAnterior.qtd > 0 ? pisoAnterior.geral : null,
            formato: "moeda",
          },
          {
            rotulo: "Piso — linhas importadas",
            atual: pisoAtual.qtd,
            anterior: pisoAnterior && pisoAnterior.qtd > 0 ? pisoAnterior.qtd : null,
          },
        );
        if (!pisoAnterior || pisoAnterior.qtd === 0) {
          avisos.push("Piso sem linhas importadas no mês anterior: valor sem base.");
        }
      } else {
        avisos.push(
          `Piso sem linhas importadas em ${comparativo.rotuloAtual}: nenhum valor salarial comparado.`,
        );
      }
    } else if (!podeSalarial) {
      avisos.push("Sem permissão salarial: Piso e folha não entram no comparativo.");
    }
    return {
      linhas: [...compararLinhas(linhas), ...presencas.linhas],
      listas: presencas.listas,
      aviso: avisos.join(" "),
    };
  }, [comparativoAtivo, dados, comparativo, podeSalarial, query.data, fechamentoUsado]);

  const exportar = () => {
    if (!dados || !guardExportacao()) return;
    if (comparativoAtivo && !comparativoDados) {
      toast.error("Aguarde o comparativo carregar para exportar com a aba COMPARATIVO.");
      return;
    }
    exportarPlanilhaGeralServidoresXlsx({
      dados,
      mapa: mapaExibido,
      valores,
      folha: folhaDoAno,
      piso: pisoDoAno,
      reconciliacao,
      parametros,
      ano,
      competenciaLabel: pisoCompetenciaUsada && !snapshotFinanceiro
        ? `${competenciaLabel} · rubricas do Piso: ${pisoCompetenciaUsada}`
        : competenciaLabel,
      unidadeLabel: contexto.unidadeLabel,
      fonteInfo,
      incluirSalariais: podeSalarial,
      comparativo: comparativoDados
        ? {
            rotuloAtual: comparativo.rotuloAtual,
            rotuloAnterior: comparativo.rotuloAnterior,
            linhas: comparativoDados.linhas,
            listas: comparativoDados.listas,
            aviso: comparativoDados.aviso,
          }
        : null,
    });
    toast.success(
      comparativoDados
        ? "Planilha Geral exportada com a aba COMPARATIVO."
        : podeSalarial
          ? "Planilha Geral exportada com as 6 abas."
          : "Planilha exportada só com as abas quantitativas (sem permissão salarial).",
    );
  };

  const graficoLocais = useMemo(
    () =>
      dados
        ? dados.macros.map((macro) => ({
            local: rotuloMacro(macro, mapaExibido),
            EFETIVOS: dados.porMacro[macro]?.efetivos ?? 0,
            PRESTADORES: dados.porMacro[macro]?.prestadores ?? 0,
          }))
        : [],
    [dados, mapaExibido],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Planilha Geral de Servidores</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Reproduz a planilha institucional em 6 abas (GERAL CARGOS, QTD POR FUNÇÃO E SETOR ATIVOS,
            AFASTADOS, VALORES SALARIAIS, VALOR FOLHA e PISO), agrupada por <strong>função</strong>, com
            PMM como classe própria e fórmulas vivas. Competência fechada reproduz o snapshot imutável;
            sem fechamento, é o retrato atual do cadastro — nenhum valor é inventado.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BotaoCompararMesAnterior
            ativo={comparativoAtivo}
            onToggle={() => setComparativoAtivo((v) => !v)}
            disabled={!dados}
          />
          {podeFechar && competenciaSelecionada && (
            confirmandoFechamento ? (
              <>
                <Button
                  variant="destructive"
                  disabled={fecharMutation.isPending || !escopoSecretariaToda}
                  onClick={() => fecharMutation.mutate()}
                >
                  <Lock className="mr-2 h-4 w-4" />
                  Confirmar fechamento {competenciaLabel}
                  {fechamentosCompetencia.length ? ` (nova versão ${fechamentosCompetencia[0].versao + 1})` : ""}
                </Button>
                <Button variant="outline" onClick={() => setConfirmandoFechamento(false)}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                disabled={!dadosRetrato}
                title={
                  escopoSecretariaToda
                    ? "Congela função × macro-setor × classe, afastados, valores, folha e Piso do mês em snapshot imutável versionado"
                    : "Limpe o filtro de unidade: o fechamento oficial é da secretaria toda"
                }
                onClick={() => setConfirmandoFechamento(true)}
              >
                <Lock className="mr-2 h-4 w-4" />
                Fechar competência (snapshot)
              </Button>
            )
          )}
          <Button onClick={exportar} disabled={!dados || !canExport} title={tituloSemPermissao}>
            <Download className="mr-2 h-4 w-4" />
            Exportar planilha (.xlsx)
          </Button>
        </div>
      </div>

      <p
        role="status"
        className={
          fechamentoUsado
            ? "rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
            : "rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        }
      >
        {fonteInfo}
        {fechamentosCompetencia.length > 1 && (
          <>
            {" "}Versões deste fechamento:{" "}
            {fechamentosCompetencia.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`mx-1 underline ${fechamentoUsado?.id === f.id ? "font-bold" : ""}`}
                onClick={() => setVersaoSelecionada(f.versao)}
              >
                v{f.versao}
              </button>
            ))}
          </>
        )}
        {podeFechar && competenciaSelecionada && !escopoSecretariaToda && (
          <> Para fechar, limpe o filtro de unidade (fechamento oficial é da secretaria toda).</>
        )}
      </p>

      {!podeSalarial && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Sem permissão de dados salariais (piso.visualizar / profissional.dados_salariais): as abas VALORES
          SALARIAIS, VALOR FOLHA e PISO não são geradas. A exportação sai só com as abas quantitativas.
        </p>
      )}

      <QueryFeedback error={query.isError} onRetry={() => query.refetch()} label="planilha geral" />

      {comparativoAtivo && (
        <PainelComparativoMesAnterior
          rotuloAtual={comparativo.rotuloAtual}
          rotuloAnterior={comparativo.rotuloAnterior}
          linhas={comparativoDados?.linhas ?? []}
          listas={comparativoDados?.listas}
          aviso={comparativoDados?.aviso}
          loading={comparativo.query.isLoading || !dados}
          error={comparativo.query.isError}
          onRetry={() => comparativo.query.refetch()}
        />
      )}

      {query.isLoading || !dados ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Ativos (quadro)" value={dados.ativos.total} hint={`${dados.ativos.efetivos} efetivos · ${dados.ativos.prestadores} prestadores`} />
            <KpiCard label="Em exercício" value={dados.trabalhando.total} hint={`${dados.feriasLicencaPremio} de férias/licença prêmio`} />
            <KpiCard label="Médicos (incl. PMM)" value={dados.medicos.total} hint={`${dados.medicos.efetivos} efetivos · ${dados.medicos.prestadores} empresa · ${dados.medicos.pmm} PMM`} />
            <KpiCard label="Total da secretaria" value={dados.totalSecretaria} hint={`afastados ${dados.afastados.total} · desligados ${dados.desligados} · sem função ${dados.pendencias.semFuncaoAtivos}`} />
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Pendências cadastrais</h3>
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                [`Sem função (ativos): ${dados.pendencias.semFuncaoAtivos}`, dados.pendencias.semFuncaoAtivos],
                [`Sem macro-setor: ${dados.pendencias.semMacroAtivos}`, dados.pendencias.semMacroAtivos],
                [`Planejamento: ${dados.pendencias.planejamentoAtivos || "sem fonte"}`, dados.pendencias.planejamentoAtivos ? 0 : 1],
                [`Conselho de Saúde: ${dados.pendencias.conselhoAtivos || "sem fonte"}`, dados.pendencias.conselhoAtivos ? 0 : 1],
                [`Afastados sem validade: ${dados.pendencias.afastadosSemValidade}`, dados.pendencias.afastadosSemValidade],
                [`Validade vencida: ${dados.pendencias.afastadosValidadeVencida}`, dados.pendencias.afastadosValidadeVencida],
                [`Sem salário-base: ${dados.pendencias.ativosSemSalarioBase}`, dados.pendencias.ativosSemSalarioBase],
              ].map(([rotulo, qtd]) => (
                <span
                  key={String(rotulo)}
                  className={
                    Number(qtd) > 0
                      ? "rounded-full border border-red-300 bg-red-50 px-2 py-1 font-medium text-red-900"
                      : "rounded-full border bg-muted/40 px-2 py-1 text-muted-foreground"
                  }
                >
                  {rotulo}
                </span>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Classes dos ativos:{" "}
              {CLASSES_DETALHADAS.map((c) => `${ROTULO_CLASSE[c]} ${dados.ativos.classes[c]}`).join(" · ")}.
              Vínculos: {dados.vinculosAtivos.map((v) => `${v.nome}: ${v.qtd}`).join(" · ")}.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Ativos por local (macro-setor)</h3>
            <div className="h-72 rounded-md border bg-card p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={graficoLocais} margin={{ top: 8, right: 16, left: 0, bottom: 32 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="local" angle={-30} textAnchor="end" interval={0} height={56} fontSize={11} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="EFETIVOS" stackId="ativos" fill="#b45309" />
                  <Bar dataKey="PRESTADORES" stackId="ativos" fill="#0f766e" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-auto rounded-md border bg-card">
              <table className="w-full table-auto text-sm">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="p-2">Local</th>
                    <th className="p-2 text-right">Efetivos</th>
                    <th className="p-2 text-right">Prestadores</th>
                    <th className="p-2 text-right">Total</th>
                    <th className="p-2 text-right">Afastados</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.macros.map((macro) => (
                    <tr key={macro} className="border-t">
                      <td className="p-2 font-medium">
                        {rotuloMacro(macro, mapaExibido)}
                        {(macro === "PLANEJAMENTO" || macro === "CONSELHO_SAUDE") &&
                          (dados.porMacro[macro]?.total ?? 0) === 0 && (
                            <span className="ml-2 rounded bg-red-100 px-1 text-xs font-semibold text-red-900">
                              SEM FONTE NO CADASTRO
                            </span>
                          )}
                      </td>
                      <td className="p-2 text-right">{dados.porMacro[macro]?.efetivos ?? 0}</td>
                      <td className="p-2 text-right">{dados.porMacro[macro]?.prestadores ?? 0}</td>
                      <td className="p-2 text-right font-semibold">{dados.porMacro[macro]?.total ?? 0}</td>
                      <td className="p-2 text-right">{dados.afastadosPorMacro[macro]?.total ?? 0}</td>
                    </tr>
                  ))}
                  <tr className="border-t bg-muted/30 font-semibold">
                    <td className="p-2">TOTAL</td>
                    <td className="p-2 text-right">{dados.ativos.efetivos}</td>
                    <td className="p-2 text-right">{dados.ativos.prestadores}</td>
                    <td className="p-2 text-right">{dados.ativos.total}</td>
                    <td className="p-2 text-right">{dados.afastados.total}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Regra: Efetivos = vínculo Efetivo; Prestadores = demais vínculos (inclusive PMM, classe própria no
              detalhe). Ativos = status ativo + férias + licença prêmio. SEM MACRO-SETOR reúne SMS sem setor e
              ASSISTENCIA A SAUDE para o total fechar.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Funções dos ativos ({dados.matriz.length})</h3>
            <div className="max-h-96 overflow-auto rounded-md border bg-card">
              <table className="w-full table-auto text-sm">
                <thead className="sticky top-0 bg-muted/40 text-left">
                  <tr>
                    <th className="p-2">Função</th>
                    <th className="p-2 text-right">Efetivos</th>
                    <th className="p-2 text-right">Prestadores</th>
                    <th className="p-2 text-right">PMM</th>
                    <th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.matriz.map((linha) => (
                    <tr key={linha.funcao} className={`border-t ${linha.semFuncao ? "bg-red-50 font-medium text-red-900" : ""}`}>
                      <td className="p-2">{linha.funcao}</td>
                      <td className="p-2 text-right">{linha.total.efetivos}</td>
                      <td className="p-2 text-right">{linha.total.prestadores}</td>
                      <td className="p-2 text-right">{linha.total.classes.pmm || "—"}</td>
                      <td className="p-2 text-right font-semibold">{linha.total.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">
              Médicos: clínicos e especialistas ({dados.medicos.total} = {dados.medicos.efetivos} efetivos +{" "}
              {dados.medicos.prestadores} prestadores/empresa + {dados.medicos.pmm} PMM)
            </h3>
            <div className="overflow-auto rounded-md border bg-card">
              <table className="w-full table-auto text-sm">
                <thead className="bg-muted/40 text-left">
                  <tr>
                    <th className="p-2">Tipo</th>
                    <th className="p-2 text-right">Efetivos</th>
                    <th className="p-2 text-right">Prestadores</th>
                    <th className="p-2 text-right">PMM</th>
                    <th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.medicos.linhas.map((linha) => (
                    <tr key={linha.rotulo} className="border-t">
                      <td className="p-2">{linha.rotulo}</td>
                      <td className="p-2 text-right">{linha.efetivos}</td>
                      <td className="p-2 text-right">{linha.prestadores}</td>
                      <td className="p-2 text-right">{linha.pmm}</td>
                      <td className="p-2 text-right font-semibold">{linha.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Lista definida de funções/cargos médicos; biomédico, bioquímico e médico veterinário ficam fora.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Afastados ({dados.afastadosLista.length})</h3>
            {dados.afastadosLista.length === 0 ? (
              <EmptyState title="Nenhum afastado no escopo" description="Ajuste a unidade selecionada." />
            ) : (
              <div className="max-h-96 overflow-auto rounded-md border bg-card">
                <table className="w-full table-auto text-sm">
                  <thead className="sticky top-0 bg-muted/40 text-left">
                    <tr>
                      <th className="p-2">Nome</th>
                      <th className="p-2">Função</th>
                      <th className="p-2">Local</th>
                      <th className="p-2">Motivo</th>
                      <th className="p-2">Validade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.afastadosLista.map((a, i) => (
                      <tr key={`${a.nome}-${i}`} className="border-t">
                        <td className="p-2">{a.nome}</td>
                        <td className="p-2">{a.funcao}</td>
                        <td className="p-2">{rotuloMacro(a.macro, mapaExibido)}</td>
                        <td className="p-2">{a.motivo}</td>
                        <td
                          className={
                            a.validadeSituacao === "vencida"
                              ? "bg-red-100 p-2 font-semibold text-red-900"
                              : a.validadeSituacao === "sem_validade"
                                ? "bg-amber-100 p-2 font-medium text-amber-900"
                                : "p-2"
                          }
                        >
                          {a.validadeSituacao === "vencida"
                            ? `${a.validade} (VENCIDA)`
                            : a.validadeSituacao === "sem_validade"
                              ? "SEM VALIDADE INFORMADA"
                              : a.validade}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {podeSalarial && (
            <>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Valores salariais por função</h3>
                <p className="text-xs text-muted-foreground">
                  Base modal do cadastro; rubricas medianas do Piso ({pisoCompetenciaUsada ?? "sem linhas do Piso no ano"}).
                  Extras e faixas INSS/IRRF dos parâmetros gravados
                  {parametros?.capturadoEm ? ` (capturado em ${parametros.capturadoEm})` : ""} vão na exportação.
                  Célula vazia = sem fonte, não zero.
                </p>
                <div className="max-h-96 overflow-auto rounded-md border bg-card">
                  <table className="w-full table-auto text-sm">
                    <thead className="sticky top-0 bg-muted/40 text-left">
                      <tr>
                        <th className="p-2">Função</th>
                        <th className="p-2 text-right">Qtd</th>
                        <th className="p-2 text-right">Base (modal)</th>
                        <th className="p-2 text-right">Insalubridade</th>
                        <th className="p-2 text-right">Piso</th>
                      </tr>
                    </thead>
                    <tbody>
                      {valores.map((v) => (
                        <tr key={v.funcao} className="border-t">
                          <td className="p-2">{v.funcao}</td>
                          <td className="p-2 text-right">{v.qtdAtivos}</td>
                          <td className="p-2 text-right">{moeda(v.base)}</td>
                          <td className="p-2 text-right">{moeda(v.insalubridade)}</td>
                          <td className="p-2 text-right">{moeda(v.piso)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Valor folha por setor e Piso — {ano}</h3>
                <p className="text-xs text-muted-foreground">
                  Jan–abr/2026 são histórico importado do modelo (rotulado, sem recálculo; maio fora por estar
                  parcial/inconsistente). Os snapshots do sistema não guardam bruto/líquido mensal: nesses meses o
                  valor é lacuna sinalizada na exportação e só a presença aparece. As duas fontes do Piso são
                  reconciliadas na aba PISO, nunca somadas.
                </p>
                <div className="overflow-auto rounded-md border bg-card">
                  <table className="w-full table-auto text-sm">
                    <thead className="bg-muted/40 text-left">
                      <tr>
                        <th className="p-2">Mês</th>
                        <th className="p-2 text-right">Folha líquido geral</th>
                        <th className="p-2 text-right">Piso prestadores</th>
                        <th className="p-2 text-right">Piso FOPAG</th>
                        <th className="p-2 text-right">Piso geral</th>
                        <th className="p-2">Fonte</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pisoDoAno.map((p, i) => {
                        const folhaMes = folhaDoAno[i];
                        const liquidoFolha = folhaMes?.setores.reduce(
                          (a, s) => a + (s.prestadoresLiquido ?? 0) + (s.fopagLiquido ?? 0),
                          0,
                        );
                        const temFolha = folhaMes?.setores.some(
                          (s) => s.prestadoresLiquido != null || s.fopagLiquido != null,
                        );
                        const rec = reconciliacao[i];
                        return (
                          <tr key={p.mes} className="border-t">
                            <td className="p-2">{p.rotulo}</td>
                            <td className="p-2 text-right">{temFolha ? moeda(liquidoFolha) : "— (lacuna)"}</td>
                            <td className="p-2 text-right">{moeda(p.prestadores)}</td>
                            <td className="p-2 text-right">{moeda(p.fopag)}</td>
                            <td className="p-2 text-right font-semibold">{moeda(p.geral)}</td>
                            <td className="p-2 text-xs text-muted-foreground">
                              {folhaMes?.fonte === "historico_modelo"
                                ? "Histórico do modelo"
                                : folhaMes?.fonte === "sistema_sem_bruto_liquido"
                                  ? "Snapshot sem bruto/líquido"
                                  : "Lacuna"}
                              {p.qtd ? ` · ${p.qtd} linhas do Piso` : p.fonte === "historico_modelo" ? " · Piso histórico" : " · sem linhas do Piso"}
                              {rec && rec.cpLinhas > 0
                                ? ` · 2ª fonte: ${rec.cpLinhas} linhas, diferença ${moeda(rec.diferencaComplementacao)}`
                                : ""}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">
              Mapa de macro-setores {query.data?.mapaDoBanco ? "(cadastro editável)" : "(padrão em código — tabela ainda sem linhas)"}
            </h3>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {mapaExibido.map((m) => (
                <li key={m.codigo}>
                  <strong className="text-foreground">{m.rotulo}:</strong> {m.observacao}
                </li>
              ))}
            </ul>
            {podeEditarMapa && query.data?.mapaDoBanco && (
              <div className="space-y-2 rounded-md border bg-card p-3">
                <p className="text-xs text-muted-foreground">
                  Editar o mapa muda o retrato atual e os próximos fechamentos; fechamentos antigos guardam o mapa
                  da época e não mudam. Um trecho de nome por linha, em caixa alta.
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="rounded-md border bg-background p-2 text-sm"
                    value={macroEditando}
                    onChange={(e) => setMacroEditando(e.target.value)}
                  >
                    <option value="">Selecione o macro-setor…</option>
                    {mapaAtual.map((m) => (
                      <option key={m.codigo} value={m.codigo}>
                        {m.rotulo}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    disabled={!macroEditando || salvarMapaMutation.isPending}
                    onClick={() => salvarMapaMutation.mutate()}
                  >
                    Salvar mapa
                  </Button>
                </div>
                {macroEditando && (
                  <div className="grid gap-2 md:grid-cols-3">
                    <label className="text-xs">
                      Trechos de SETOR (um por linha)
                      <textarea
                        className="mt-1 h-24 w-full rounded-md border bg-background p-2 text-sm"
                        value={macroSetoresTexto}
                        onChange={(e) => setMacroSetoresTexto(e.target.value)}
                      />
                    </label>
                    <label className="text-xs">
                      Trechos de UNIDADE (um por linha)
                      <textarea
                        className="mt-1 h-24 w-full rounded-md border bg-background p-2 text-sm"
                        value={macroUnidadesTexto}
                        onChange={(e) => setMacroUnidadesTexto(e.target.value)}
                      />
                    </label>
                    <label className="text-xs">
                      Observação
                      <textarea
                        className="mt-1 h-24 w-full rounded-md border bg-background p-2 text-sm"
                        value={macroObservacao}
                        onChange={(e) => setMacroObservacao(e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
