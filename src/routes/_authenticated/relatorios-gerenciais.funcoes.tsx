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
import { downloadCsv } from "@/lib/csv-export";
import { listFuncoesGerencial, type FuncaoPreset } from "@/lib/relatorios-gerenciais";
import { IntelligencePanel } from "@/components/relatorios-gerenciais/intelligence-panel";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { useRelatoriosGerenciaisContexto } from "@/hooks/use-relatorios-gerenciais-contexto";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/funcoes")({ 
  component: FuncoesGerencial,
});

const PRESETS: { value: FuncaoPreset; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "com_profissionais", label: "Com profissionais" },
  { value: "sem_profissionais", label: "Sem profissionais" },
];

function FuncoesGerencial() {
  const contexto = useRelatoriosGerenciaisContexto();
  const [preset, setPreset] = useState<FuncaoPreset>("todas");
  const [exportandoXlsx, setExportandoXlsx] = useState(false);
  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["rel-ger", "funcoes", preset, contexto.unidadeId],
    queryFn: () => listFuncoesGerencial(preset, contexto.unidadeId),
    staleTime: 60_000,
  });

  const ordenadas = useMemo(
    () =>
      [...rows].sort(
        (a, b) => b.qtd_profissionais - a.qtd_profissionais || a.nome.localeCompare(b.nome),
      ),
    [rows],
  );
  const totais = useMemo(
    () => ({
      total: rows.length,
      ocupadas: rows.filter((r) => r.qtd_profissionais > 0).length,
      profissionais: rows.reduce((a, r) => a + r.qtd_profissionais, 0),
    }),
    [rows],
  );

  function exportCsv() {
    downloadCsv(`funcoes-${preset}-${contexto.arquivoContexto}`, ordenadas, [
      { header: "Função", value: (r) => r.nome },
      { header: "Código", value: (r) => r.codigo ?? "" },
      { header: "Gratificação (%)", value: (r) => r.gratificacao_percentual ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
    ]);
  }

  async function exportXlsx() {
    setExportandoXlsx(true);
    try {
      const { downloadXlsx } = await import("@/lib/xlsx-export");
      downloadXlsx(`funcoes-${preset}-${contexto.arquivoContexto}`, ordenadas, [
      { header: "Função", value: (r) => r.nome },
      { header: "Código", value: (r) => r.codigo ?? "" },
      { header: "Gratificação (%)", value: (r) => r.gratificacao_percentual ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
      ], { sheetName: "Funções", titulo: `Funções · ${contexto.unidadeLabel} · ${contexto.competenciaFiltroLabel}` });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao gerar o XLSX.");
    } finally {
      setExportandoXlsx(false);
    }
  }

  function relatorioAbnt() {
    const comGratificacao = ordenadas.filter((r) => (r.gratificacao_percentual ?? 0) > 0);
    return {
      arquivo: `relatorio-funcoes-${preset}-${contexto.arquivoContexto}`,
      titulo: "Relatório Gerencial de Funções Gratificadas",
      subtitulo: `Visão: ${PRESETS.find((p) => p.value === preset)?.label ?? "Todas"} · ${contexto.unidadeLabel}`,
      filtros: [
        { label: "Visão", valor: PRESETS.find((p) => p.value === preset)?.label ?? "—" },
        { label: "Unidade", valor: contexto.unidadeLabel },
        { label: "Competência de frequência (referência)", valor: contexto.competenciaLabel },
      ],
      kpis: [
        { label: "Funções listadas", valor: totais.total },
        { label: "Funções ocupadas", valor: totais.ocupadas },
        { label: "Com gratificação", valor: comGratificacao.length },
        { label: "Profissionais designados", valor: totais.profissionais },
      ],
      graficos: [
        {
          tipo: "barras" as const,
          titulo: "2 Funções com maior número de designações",
          dados: ordenadas.map((r) => ({ label: r.nome, valor: r.qtd_profissionais })),
          limite: 10,
        },
        {
          tipo: "barras" as const,
          titulo: "2.1 Percentual de gratificação por função",
          dados: comGratificacao.map((r) => ({
            label: r.nome,
            valor: r.gratificacao_percentual ?? 0,
          })),
          limite: 10,
        },
      ],
      colunas: [
        { header: "Função", value: (r: (typeof ordenadas)[number]) => r.nome },
        { header: "Código", value: (r: (typeof ordenadas)[number]) => r.codigo },
        {
          header: "Gratificação (%)",
          value: (r: (typeof ordenadas)[number]) => r.gratificacao_percentual,
          align: "right" as const,
        },
        { header: "Status", value: (r: (typeof ordenadas)[number]) => r.status },
        {
          header: "Profissionais",
          value: (r: (typeof ordenadas)[number]) => r.qtd_profissionais,
          align: "right" as const,
        },
      ],
      linhas: ordenadas,
      notas: [
        "Designações para função gratificada devem estar amparadas em ato administrativo publicado.",
      ],
      assinaturas: ["Coordenação de Gestão de Pessoas", "Secretário(a) Municipal de Saúde"],
    };
  }

  return (
    <div className="space-y-4">
      <IntelligencePanel foco="funcoes" titulo="Funções" />
      <QueryFeedback error={isError} onRetry={() => refetch()} label="funções" />
      <Tabs value={preset} onValueChange={(v) => setPreset(v as FuncaoPreset)}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          {PRESETS.map((p) => (
            <TabsTrigger key={p.value} value={p.value} className="text-xs">
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows.length}>
          <Download className="mr-1 h-4 w-4" /> CSV
        </Button>
        <Button size="sm" variant="outline" onClick={() => void exportXlsx()} disabled={!rows.length || exportandoXlsx}>
          <Download className="mr-1 h-4 w-4" /> {exportandoXlsx ? "Gerando XLSX…" : "XLSX"}
        </Button>
        <BotaoRelatorioAbnt relatorio={relatorioAbnt} disabled={!rows.length} />
      </div>


      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Funções" value={totais.total} />
        <KpiCard label="Ocupadas" value={totais.ocupadas} tone="success" />
        <KpiCard label="Profissionais" value={totais.profissionais} />
      </div>

      <div className="overflow-auto rounded-md border bg-card">
        <table className="w-full table-auto text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="p-2">Função</th>
              <th className="p-2">Código</th>
              <th className="p-2 text-right">Gratificação %</th>
              <th className="p-2">Status</th>
              <th className="p-2 text-right">Profissionais</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 5 }, (_, row) => (
                  <tr key={`loading-${row}`} className="border-t">
                    {Array.from({ length: 5 }, (_, column) => (
                      <td key={column} className="p-2">
                        <Skeleton className="h-4 w-full max-w-[180px]" />
                      </td>
                    ))}
                  </tr>
                ))}
            {!isLoading && !isError && rows.length === 0 && (
              <tr>
                <td colSpan={5}>
                  <EmptyState title="Nenhuma função encontrada" description="Ajuste os filtros." />
                </td>
              </tr>
            )}
            {ordenadas.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2 font-medium">{r.nome}</td>
                <td className="p-2 font-mono text-xs">{r.codigo ?? "—"}</td>
                <td className="p-2 text-right tabular-nums">{r.gratificacao_percentual ?? "—"}</td>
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
