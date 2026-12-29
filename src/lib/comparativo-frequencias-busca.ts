/**
 * Busca (somente SELECT) e exportação do comparativo com o mês anterior
 * baseado nas folhas de frequência — Planilha Geral, Unidades, Cargos e
 * Profissionais (decisão do Artemio, 28/12/2026).
 *
 * A consulta do mês anterior só roda quando o comparativo está ligado
 * (`enabled` do hook). O escopo de unidades é o mesmo do relatório nas
 * duas competências: ou a lista já resolvida pela tela
 * (`unidadesFiltro`: null = todas as permitidas, [] = nenhuma), ou o
 * escopo do usuário via `get_my_user_context` + unidade solicitada no
 * contexto, como fazem as demais listagens gerenciais. A RLS continua
 * valendo por cima. Sem CPF e sem nenhum valor salarial: só presença
 * (profissional, unidade, cargo) nas folhas dos dois meses.
 */
import { useQuery } from "@tanstack/react-query";
import * as XLSX from "xlsx-js-style";
import { supabase } from "@/integrations/supabase/client";
import {
  idsDoEscopo,
  resolverEscopoUnidades,
  unidadeDentroDoEscopo,
} from "@/lib/escopo-unidades";
import { toCsv, type CsvColumn } from "@/lib/csv-export";
import type { XlsxColumn } from "@/lib/xlsx-export";
import { linhasExportacaoComparativo, type LinhaComparada } from "@/lib/comparativo-relatorios";
import {
  agruparPresencas,
  resolverCompetenciasComparativo,
  rotulosComparativo,
  type CompetenciaComparativo,
  type LinhaPresencaBruta,
  type PresencaFolha,
} from "@/lib/comparativo-frequencias";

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

function emLotes<T>(itens: readonly T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

type EscopoComparativo =
  | { tipo: "lista"; unidadesFiltro: string[] | null }
  | { tipo: "usuario"; unidadeIdSolicitada: string | null };

async function resolverFiltroUnidades(
  escopo: EscopoComparativo,
): Promise<string[] | null> {
  if (escopo.tipo === "lista") return escopo.unidadesFiltro;
  const { data: userData, error } = await supabase.rpc("get_my_user_context");
  if (error) throw error;
  const userCtx = userData as unknown as {
    id: string;
    is_master: boolean;
    perfil_codigo?: string | null;
    acesso_todas_unidades?: boolean | null;
    unidades: string[];
  };
  const escopoUnidades = resolverEscopoUnidades(userCtx);
  // Mesma regra oficial de aplicarEscopoUnidades: solicitada fora do
  // escopo = zero linhas ([]), nunca "todas".
  if (escopo.unidadeIdSolicitada) {
    return unidadeDentroDoEscopo(escopoUnidades, escopo.unidadeIdSolicitada)
      ? [escopo.unidadeIdSolicitada]
      : [];
  }
  return idsDoEscopo(escopoUnidades);
}

async function presencasDaCompetencia(
  competenciaId: string,
  unidadesFiltro: string[] | null,
): Promise<PresencaFolha[]> {
  if (unidadesFiltro !== null && unidadesFiltro.length === 0) return [];

  const competenciaUnidades = await buscarTudo<{ id: string; unidade_id: string }>(
    (inicio, fim) => {
      let q = supabase
        .from("competencia_unidades")
        .select("id, unidade_id")
        .eq("competencia_id", competenciaId)
        .is("deleted_at", null);
      if (unidadesFiltro) q = q.in("unidade_id", unidadesFiltro);
      return q.order("id").range(inicio, fim) as unknown as PromiseLike<{
        data: Array<{ id: string; unidade_id: string }> | null;
        error: unknown;
      }>;
    },
  );
  const unidadePorCompetenciaUnidade = new Map(
    competenciaUnidades.map((cu) => [cu.id, cu.unidade_id]),
  );

  type LinhaEfetivo = {
    profissional_id: string;
    cargo_id: string | null;
    frequencia_id: string;
  };
  const linhasEfetivos: LinhaEfetivo[] = [];
  for (const lote of emLotes(competenciaUnidades.map((cu) => cu.id), 100)) {
    const folhas = await buscarTudo<{ id: string; competencia_unidade_id: string }>(
      (inicio, fim) =>
        supabase
          .from("frequencias")
          .select("id, competencia_unidade_id")
          .in("competencia_unidade_id", lote)
          .is("deleted_at", null)
          .order("id")
          .range(inicio, fim) as unknown as PromiseLike<{
          data: Array<{ id: string; competencia_unidade_id: string }> | null;
          error: unknown;
        }>,
    );
    const unidadePorFolha = new Map(
      folhas.map((f) => [f.id, unidadePorCompetenciaUnidade.get(f.competencia_unidade_id)]),
    );
    for (const loteFolhas of emLotes(folhas.map((f) => f.id), 100)) {
      const linhas = await buscarTudo<LinhaEfetivo>((inicio, fim) =>
        supabase
          .from("frequencia_profissional")
          .select("profissional_id, cargo_id, frequencia_id")
          .in("frequencia_id", loteFolhas)
          .is("deleted_at", null)
          .order("id")
          .range(inicio, fim) as unknown as PromiseLike<{
          data: LinhaEfetivo[] | null;
          error: unknown;
        }>,
      );
      for (const linha of linhas) {
        const unidadeId = unidadePorFolha.get(linha.frequencia_id);
        if (unidadeId) linhasEfetivos.push({ ...linha, frequencia_id: unidadeId });
      }
    }
  }

  const contratados = await buscarTudo<{ profissional_id: string; unidade_id: string }>(
    (inicio, fim) => {
      let q = supabase
        .from("frequencias_contratados")
        .select("profissional_id, unidade_id")
        .eq("competencia_id", competenciaId)
        .is("deleted_at", null);
      if (unidadesFiltro) q = q.in("unidade_id", unidadesFiltro);
      return q.order("id").range(inicio, fim) as unknown as PromiseLike<{
        data: Array<{ profissional_id: string; unidade_id: string }> | null;
        error: unknown;
      }>;
    },
  );

  const profissionalIds = [
    ...new Set([
      ...linhasEfetivos.map((l) => l.profissional_id),
      ...contratados.map((l) => l.profissional_id),
    ]),
  ];
  const nomeECargoAtual = new Map<string, { nome: string; cargoId: string | null }>();
  for (const lote of emLotes(profissionalIds, 200)) {
    const { data, error } = await supabase
      .from("profissionais")
      .select("id, nome_completo, cargo_id")
      .in("id", lote);
    if (error) throw error;
    for (const p of data ?? []) {
      nomeECargoAtual.set(p.id, { nome: p.nome_completo, cargoId: p.cargo_id });
    }
  }

  const [unidades, cargos] = await Promise.all([
    supabase.from("unidades").select("id, nome").is("deleted_at", null),
    supabase.from("cargos").select("id, nome"),
  ]);
  if (unidades.error) throw unidades.error;
  if (cargos.error) throw cargos.error;
  const nomeUnidade = new Map((unidades.data ?? []).map((u) => [u.id, u.nome]));
  const nomeCargo = new Map((cargos.data ?? []).map((c) => [c.id, c.nome]));

  const brutas: LinhaPresencaBruta[] = [
    ...linhasEfetivos.map((l) => ({
      profissionalId: l.profissional_id,
      nome: nomeECargoAtual.get(l.profissional_id)?.nome ?? "",
      unidadeId: l.frequencia_id, // já convertido para unidade_id acima
      unidadeNome: nomeUnidade.get(l.frequencia_id) ?? "",
      cargoId: l.cargo_id,
      cargoNome: l.cargo_id ? (nomeCargo.get(l.cargo_id) ?? null) : null,
      fonte: "efetivos" as const,
    })),
    ...contratados.map((l) => {
      // Contratados não guardam o cargo da época: usa o cargo atual do
      // cadastro só para exibição (igual nos dois meses, não vira "mudou").
      const cargoAtual = nomeECargoAtual.get(l.profissional_id)?.cargoId ?? null;
      return {
        profissionalId: l.profissional_id,
        nome: nomeECargoAtual.get(l.profissional_id)?.nome ?? "",
        unidadeId: l.unidade_id,
        unidadeNome: nomeUnidade.get(l.unidade_id) ?? "",
        cargoId: cargoAtual,
        cargoNome: cargoAtual ? (nomeCargo.get(cargoAtual) ?? null) : null,
        fonte: "contratados" as const,
      };
    }),
  ];
  return agruparPresencas(brutas);
}

export type ResultadoComparativoFrequencias = {
  atuais: PresencaFolha[];
  /** null = competência anterior inexistente (sem base). */
  anteriores: PresencaFolha[] | null;
};

/**
 * Hook do comparativo: só consulta quando `ativo`. Competência atual é a
 * selecionada no contexto ou a mais recente; a anterior é o mês
 * imediatamente anterior (inexistente = sem base, sem pular mês).
 */
export function useComparativoFrequencias(opcoes: {
  ativo: boolean;
  competencias: readonly CompetenciaComparativo[] | undefined;
  competenciaIdSelecionada: string | null | undefined;
  /** Unidade do contexto (relatórios gerenciais). Ignorada se `unidadesFiltro` vier. */
  unidadeIdSolicitada?: string | null;
  /** Escopo já resolvido pela tela (Planilha Geral): null = todas permitidas. */
  unidadesFiltro?: string[] | null;
  chaveExtra?: string;
}) {
  const { atual, anterior } = resolverCompetenciasComparativo(
    opcoes.competencias ?? [],
    opcoes.competenciaIdSelecionada,
  );
  const { rotuloAtual, rotuloAnterior } = rotulosComparativo(atual, anterior);
  const escopo: EscopoComparativo =
    opcoes.unidadesFiltro !== undefined
      ? { tipo: "lista", unidadesFiltro: opcoes.unidadesFiltro }
      : { tipo: "usuario", unidadeIdSolicitada: opcoes.unidadeIdSolicitada ?? null };

  const query = useQuery<ResultadoComparativoFrequencias>({
    queryKey: [
      "comparativo-frequencias",
      atual?.id ?? null,
      anterior?.id ?? null,
      escopo.tipo === "lista"
        ? (escopo.unidadesFiltro?.join(",") ?? "todas")
        : (escopo.unidadeIdSolicitada ?? "todas-permitidas"),
      opcoes.chaveExtra ?? "",
    ],
    enabled: opcoes.ativo && !!atual,
    staleTime: 60_000,
    queryFn: async () => {
      const unidadesFiltro = await resolverFiltroUnidades(escopo);
      const atuais = await presencasDaCompetencia(atual!.id, unidadesFiltro);
      const anteriores = anterior
        ? await presencasDaCompetencia(anterior.id, unidadesFiltro)
        : null;
      return { atuais, anteriores };
    },
  });

  return { atual, anterior, rotuloAtual, rotuloAnterior, query };
}

/* ------------------------------------------------------------------ */
/* Exportação junto: CSV com seção do comparativo e XLSX com 2 abas.   */
/* Quem chama já aplicou a trava de exportação/permissão do relatório. */
/* ------------------------------------------------------------------ */

export type ComparativoExportavel = {
  rotuloAtual: string;
  rotuloAnterior: string;
  linhas: LinhaComparada[];
  listas?: Array<{ titulo: string; itens: string[] }>;
  aviso?: string | null;
};

function linhasComparativoCsv(comp: ComparativoExportavel) {
  const linhas = linhasExportacaoComparativo(comp.linhas, comp.rotuloAtual, comp.rotuloAnterior);
  const colunas: CsvColumn<Record<string, string | number>>[] = [
    { header: "Indicador", value: (r) => r.Indicador },
    { header: comp.rotuloAtual, value: (r) => r[comp.rotuloAtual] },
    { header: comp.rotuloAnterior, value: (r) => r[comp.rotuloAnterior] },
    { header: "Diferença", value: (r) => r["Diferença"] },
    { header: "Variação %", value: (r) => r["Variação %"] },
  ];
  let texto = toCsv(linhas, colunas);
  for (const lista of comp.listas ?? []) {
    texto += `\n${lista.titulo} (${lista.itens.length})\n`;
    texto += toCsv(
      lista.itens.map((item) => ({ item })),
      [{ header: "Nome — unidade · cargo", value: (r) => r.item }],
    );
  }
  if (comp.aviso) texto += `\nObservação: ${comp.aviso}\n`;
  return texto;
}

/** CSV do relatório + seção COMPARATIVO no mesmo arquivo. */
export function downloadCsvComComparativo<T>(
  filename: string,
  rows: T[],
  columns: CsvColumn<T>[],
  comparativo: ComparativoExportavel | null,
) {
  let texto = toCsv(rows, columns);
  if (comparativo) {
    texto += `\n\nCOMPARATIVO COM O MÊS ANTERIOR (${comparativo.rotuloAtual} x ${comparativo.rotuloAnterior})\n`;
    texto += linhasComparativoCsv(comparativo);
  }
  const blob = new Blob(["\ufeff" + texto], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 0);
}

const BORDA = { style: "thin", color: { rgb: "D9D9D9" } } as const;
const ESTILO_CABECALHO = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 },
  fill: { fgColor: { rgb: "B45309" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: { top: BORDA, bottom: BORDA, left: BORDA, right: BORDA },
} as const;

function abaDeLinhas(
  titulo: string | undefined,
  cabecalhos: string[],
  linhas: Array<Array<string | number | null>>,
  larguras: number[],
) {
  const aoa: Array<Array<string | number | null>> = [];
  if (titulo) aoa.push([titulo]);
  aoa.push(cabecalhos);
  aoa.push(...linhas);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const linhaCabecalho = titulo ? 1 : 0;
  if (titulo) {
    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: cabecalhos.length - 1 } }];
    const ref = XLSX.utils.encode_cell({ r: 0, c: 0 });
    if (ws[ref]) {
      ws[ref].s = {
        font: { bold: true, sz: 13, color: { rgb: "1F2937" } },
        alignment: { horizontal: "left", vertical: "center" },
      };
    }
  }
  cabecalhos.forEach((_, i) => {
    const ref = XLSX.utils.encode_cell({ r: linhaCabecalho, c: i });
    if (ws[ref]) ws[ref].s = ESTILO_CABECALHO;
  });
  ws["!cols"] = larguras.map((wch) => ({ wch }));
  ws["!freeze"] = { xSplit: "0", ySplit: String(linhaCabecalho + 1) };
  return ws;
}

/** XLSX do relatório + aba COMPARATIVO (indicadores e listas) no mesmo arquivo. */
export function downloadXlsxComComparativo<T>(
  filename: string,
  rows: T[],
  columns: XlsxColumn<T>[],
  opts: { sheetName: string; titulo?: string },
  comparativo: ComparativoExportavel | null,
) {
  const wb = XLSX.utils.book_new();
  const linhasRelatorio = rows.map((r) =>
    columns.map((c) => {
      const valor = c.value(r);
      return valor === null || valor === undefined ? null : valor;
    }),
  );
  XLSX.utils.book_append_sheet(
    wb,
    abaDeLinhas(
      opts.titulo,
      columns.map((c) => c.header),
      linhasRelatorio,
      columns.map((c) => c.largura ?? Math.min(42, Math.max(c.header.length + 2, 14))),
    ),
    opts.sheetName.slice(0, 31),
  );

  if (comparativo) {
    const linhasComp = linhasExportacaoComparativo(
      comparativo.linhas,
      comparativo.rotuloAtual,
      comparativo.rotuloAnterior,
    ).map((l) => [
      String(l.Indicador),
      l[comparativo.rotuloAtual],
      l[comparativo.rotuloAnterior],
      l["Diferença"],
      l["Variação %"],
    ]);
    for (const lista of comparativo.listas ?? []) {
      linhasComp.push([]);
      linhasComp.push([`${lista.titulo} (${lista.itens.length})`]);
      for (const item of lista.itens) linhasComp.push([item]);
    }
    if (comparativo.aviso) {
      linhasComp.push([]);
      linhasComp.push([`Observação: ${comparativo.aviso}`]);
    }
    XLSX.utils.book_append_sheet(
      wb,
      abaDeLinhas(
        `Comparativo com o mês anterior — ${comparativo.rotuloAtual} x ${comparativo.rotuloAnterior}`,
        ["Indicador", comparativo.rotuloAtual, comparativo.rotuloAnterior, "Diferença", "Variação %"],
        linhasComp,
        [56, 20, 20, 16, 14],
      ),
      "COMPARATIVO",
    );
  }

  const nome = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, nome, { bookType: "xlsx" });
}
