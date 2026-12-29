import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KpiCard } from "@/components/shared/KpiCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { useCompetenciasLookup } from "@/hooks/use-lookups";
import {
  BotaoCompararMesAnterior,
  PainelComparativoMesAnterior,
} from "@/components/relatorios/comparativo-mes-anterior";
import { compararLinhas } from "@/lib/comparativo-relatorios";
import {
  blocoAbntComparativo,
  compararPresencas,
  linhasPresencaPorGrupo,
} from "@/lib/comparativo-frequencias";
import {
  downloadCsvComComparativo,
  downloadXlsxComComparativo,
  useComparativoFrequencias,
} from "@/lib/comparativo-frequencias-busca";
import { listCargosGerencial, type CargoPreset } from "@/lib/relatorios-gerenciais";
import { IntelligencePanel } from "@/components/relatorios-gerenciais/intelligence-panel";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { useRelatoriosGerenciaisContexto } from "@/hooks/use-relatorios-gerenciais-contexto";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/cargos")({ 
  component: CargosGerencial,
});

const PRESETS: { value: CargoPreset; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "com_profissionais", label: "Com profissionais" },
  { value: "sem_profissionais", label: "Sem profissionais" },
];

function CargosGerencial() {
  const contexto = useRelatoriosGerenciaisContexto();
  const [preset, setPreset] = useState<CargoPreset>("todos");
  const [exportandoXlsx, setExportandoXlsx] = useState(false);
  const [comparativoAtivo, setComparativoAtivo] = useState(false);
  const { data: competencias } = useCompetenciasLookup();
  const comparativo = useComparativoFrequencias({
    ativo: comparativoAtivo,
    competencias,
    competenciaIdSelecionada: contexto.competenciaId,
    unidadeIdSolicitada: contexto.unidadeId,
  });
  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["rel-ger", "cargos", preset, contexto.unidadeId],
    queryFn: () => listCargosGerencial(preset, contexto.unidadeId),
    staleTime: 60_000,
  });

  const ordenados = useMemo(
    () =>
      [...rows].sort(
        (a, b) => b.qtd_profissionais - a.qtd_profissionais || a.nome.localeCompare(b.nome),
      ),
    [rows],
  );
  const totais = useMemo(
    () => ({
      total: rows.length,
      profissionais: rows.reduce((a, r) => a + r.qtd_profissionais, 0),
      ocupados: rows.filter((r) => r.qtd_profissionais > 0).length,
    }),
    [rows],
  );

  const comparativoDados = useMemo(() => {
    if (!comparativoAtivo || !comparativo.query.data) return null;
    const presencas = compararPresencas(
      comparativo.query.data.atuais,
      comparativo.query.data.anteriores,
    );
    const aviso =
      "Cargos e ocupação são o cadastro atual, sem retrato do mês anterior. " +
      "A comparação real é a presença nas folhas de frequência das duas competências, no mesmo escopo; " +
      "na folha de efetivos o cargo é o da época, na de contratados é o cargo atual do cadastro" +
      (comparativo.anterior ? "." : "; a competência do mês anterior não existe no sistema (sem base).");
    return {
      linhas: [
        ...compararLinhas([
          { rotulo: "Cargos listados (cadastro atual)", atual: totais.total, anterior: null },
          { rotulo: "Cargos ocupados (cadastro atual)", atual: totais.ocupados, anterior: null },
          { rotulo: "Profissionais (cadastro atual)", atual: totais.profissionais, anterior: null },
        ]),
        ...presencas.linhas,
        ...linhasPresencaPorGrupo(
          comparativo.query.data.atuais,
          comparativo.query.data.anteriores,
          "cargo",
          ordenados.map((r) => r.nome),
        ),
      ],
      listas: presencas.listas,
      aviso,
    };
  }, [comparativoAtivo, comparativo.query.data, comparativo.anterior, totais, ordenados]);

  const comparativoExportavel = comparativoDados
    ? {
        rotuloAtual: comparativo.rotuloAtual,
        rotuloAnterior: comparativo.rotuloAnterior,
        linhas: comparativoDados.linhas,
        listas: comparativoDados.listas,
        aviso: comparativoDados.aviso,
      }
    : null;

  function exportCsv() {
    if (comparativoAtivo && !comparativoExportavel) {
      toast.error("Aguarde o comparativo carregar para exportar junto.");
      return;
    }
    downloadCsvComComparativo(`cargos-${preset}-${contexto.arquivoContexto}`, ordenados, [
      { header: "Cargo", value: (r) => r.nome },
      { header: "Código", value: (r) => r.codigo ?? "" },
      { header: "CBO", value: (r) => r.cbo ?? "" },
      { header: "Nível", value: (r) => r.nivel ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
    ], comparativoExportavel);
  }

  async function exportXlsx() {
    if (comparativoAtivo && !comparativoExportavel) {
      toast.error("Aguarde o comparativo carregar para exportar junto.");
      return;
    }
    setExportandoXlsx(true);
    try {
      downloadXlsxComComparativo(`cargos-${preset}-${contexto.arquivoContexto}`, ordenados, [
      { header: "Cargo", value: (r) => r.nome },
      { header: "Código", value: (r) => r.codigo ?? "" },
      { header: "CBO", value: (r) => r.cbo ?? "" },
      { header: "Nível", value: (r) => r.nivel ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
      ], { sheetName: "Cargos", titulo: `Cargos · ${contexto.unidadeLabel} · ${contexto.competenciaFiltroLabel}` }, comparativoExportavel);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao gerar o XLSX.");
    } finally {
      setExportandoXlsx(false);
    }
  }

  function relatorioAbnt() {
    const porNivel = new Map<string, number>();
    for (const r of ordenados) {
      const k = r.nivel || "Sem nível";
      porNivel.set(k, (porNivel.get(k) ?? 0) + 1);
    }
    return {
      arquivo: `relatorio-cargos-${preset}-${contexto.arquivoContexto}`,
      titulo: "Relatório Gerencial de Cargos",
      subtitulo: `Visão: ${PRESETS.find((p) => p.value === preset)?.label ?? "Todos"} · ${contexto.unidadeLabel}`,
      filtros: [
        { label: "Visão", valor: PRESETS.find((p) => p.value === preset)?.label ?? "—" },
        { label: "Unidade", valor: contexto.unidadeLabel },
        { label: "Competência de frequência (referência)", valor: contexto.competenciaLabel },
      ],
      kpis: [
        { label: "Cargos listados", valor: totais.total },
        { label: "Cargos ocupados", valor: totais.ocupados },
        { label: "Cargos vazios", valor: totais.total - totais.ocupados },
        { label: "Profissionais", valor: totais.profissionais },
      ],
      graficos: [
        {
          tipo: "barras" as const,
          titulo: "2 Cargos com maior ocupação",
          dados: ordenados.map((r) => ({ label: r.nome, valor: r.qtd_profissionais })),
          limite: 10,
        },
        {
          tipo: "rosca" as const,
          titulo: "2.1 Distribuição por nível",
          dados: Array.from(porNivel, ([label, valor]) => ({ label, valor })),
          limite: 6,
        },
      ],
      colunas: [
        { header: "Cargo", value: (r: (typeof ordenados)[number]) => r.nome },
        { header: "Código", value: (r: (typeof ordenados)[number]) => r.codigo },
        { header: "CBO", value: (r: (typeof ordenados)[number]) => r.cbo },
        { header: "Nível", value: (r: (typeof ordenados)[number]) => r.nivel },
        { header: "Status", value: (r: (typeof ordenados)[number]) => r.status },
        {
          header: "Profissionais",
          value: (r: (typeof ordenados)[number]) => r.qtd_profissionais,
          align: "right" as const,
        },
      ],
      linhas: ordenados,
      blocos: comparativoDados
        ? [
            blocoAbntComparativo(
              comparativoDados.linhas,
              comparativo.rotuloAtual,
              comparativo.rotuloAnterior,
              comparativoDados.aviso,
            ),
          ]
        : undefined,
      notas: [
        "Cargos sem ocupação podem indicar vagas disponíveis no quadro autorizado.",
        ...(comparativoDados
          ? [
              `Comparativo com o mês anterior (${comparativo.rotuloAtual} x ${comparativo.rotuloAnterior}): ` +
                comparativoDados.listas
                  .map((l) => `${l.titulo.toLowerCase()} ${l.itens.length}`)
                  .join(", ") +
                " na folha de frequência (listas completas na tela e no Excel/CSV).",
            ]
          : []),
      ],
      assinaturas: ["Coordenação de Gestão de Pessoas", "Secretário(a) Municipal de Saúde"],
    };
  }

  return (
    <div className="space-y-4">
      <IntelligencePanel foco="cargos" titulo="Cargos" />
      <QueryFeedback error={isError} onRetry={() => refetch()} label="cargos" />
      <Tabs value={preset} onValueChange={(v) => setPreset(v as CargoPreset)}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          {PRESETS.map((p) => (
            <TabsTrigger key={p.value} value={p.value} className="text-xs">
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap justify-end gap-2">
        <BotaoCompararMesAnterior
          ativo={comparativoAtivo}
          onToggle={() => setComparativoAtivo((v) => !v)}
          disabled={isLoading}
        />
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows.length}>
          <Download className="mr-1 h-4 w-4" /> CSV
        </Button>
        <Button size="sm" variant="outline" onClick={() => void exportXlsx()} disabled={!rows.length || exportandoXlsx}>
          <Download className="mr-1 h-4 w-4" /> {exportandoXlsx ? "Gerando XLSX…" : "XLSX"}
        </Button>
        <BotaoRelatorioAbnt relatorio={relatorioAbnt} disabled={!rows.length} />
      </div>


      {comparativoAtivo && (
        <PainelComparativoMesAnterior
          rotuloAtual={comparativo.rotuloAtual}
          rotuloAnterior={comparativo.rotuloAnterior}
          linhas={comparativoDados?.linhas ?? []}
          listas={comparativoDados?.listas}
          aviso={comparativoDados?.aviso}
          loading={comparativo.query.isLoading}
          error={comparativo.query.isError}
          onRetry={() => comparativo.query.refetch()}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Cargos" value={totais.total} />
        <KpiCard label="Ocupados" value={totais.ocupados} tone="success" />
        <KpiCard label="Profissionais" value={totais.profissionais} />
      </div>

      <div className="overflow-auto rounded-md border bg-card">
        <table className="w-full table-auto text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="p-2">Cargo</th>
              <th className="p-2">Código</th>
              <th className="p-2">CBO</th>
              <th className="p-2">Nível</th>
              <th className="p-2">Status</th>
              <th className="p-2 text-right">Profissionais</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 5 }, (_, row) => (
                  <tr key={`loading-${row}`} className="border-t">
                    {Array.from({ length: 6 }, (_, column) => (
                      <td key={column} className="p-2">
                        <Skeleton className="h-4 w-full max-w-[180px]" />
                      </td>
                    ))}
                  </tr>
                ))}
            {!isLoading && !isError && rows.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <EmptyState title="Nenhum cargo encontrado" description="Ajuste os filtros." />
                </td>
              </tr>
            )}
            {ordenados.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2 font-medium">{r.nome}</td>
                <td className="p-2 font-mono text-xs">{r.codigo ?? "—"}</td>
                <td className="p-2 font-mono text-xs">{r.cbo ?? "—"}</td>
                <td className="p-2 text-xs">{r.nivel ?? "—"}</td>
                <td className="p-2 text-xs">{r.status}</td>
                <td className="p-2 text-right tabular-nums">{r.qtd_profissionais}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
