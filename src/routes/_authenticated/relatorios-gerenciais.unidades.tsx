import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FilterBar } from "@/components/shared/FilterBar";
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
import {
  listUnidadesGerencial,
  listTiposUnidade,
  type UnidadePreset,
} from "@/lib/relatorios-gerenciais";
import { IntelligencePanel } from "@/components/relatorios-gerenciais/intelligence-panel";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { useRelatoriosGerenciaisContexto } from "@/hooks/use-relatorios-gerenciais-contexto";
import { useExportacaoRelatorio } from "@/hooks/use-exportacao-relatorio";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/unidades")({ 
  component: UnidadesGerencial,
});

const PRESETS: { value: UnidadePreset; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "ativas", label: "Ativas" },
  { value: "inativas", label: "Inativas" },
  { value: "sem_diretor", label: "Sem Diretor" },
  { value: "sem_telefone", label: "Sem Telefone" },
  { value: "sem_cnes", label: "Sem CNES" },
  { value: "sem_cnpj", label: "Sem CNPJ" },
  { value: "sem_email", label: "Sem E-mail" },
  { value: "sem_tipo", label: "Sem Tipo" },
];

function UnidadesGerencial() {
  const contexto = useRelatoriosGerenciaisContexto();
  const { canExport, tituloSemPermissao, guardExportacao } = useExportacaoRelatorio();
  const [preset, setPreset] = useState<UnidadePreset>("todas");
  const [tipo, setTipo] = useState<string>("");
  const [exportandoXlsx, setExportandoXlsx] = useState(false);
  const [comparativoAtivo, setComparativoAtivo] = useState(false);
  const { data: competencias } = useCompetenciasLookup();
  const comparativo = useComparativoFrequencias({
    ativo: comparativoAtivo,
    competencias,
    competenciaIdSelecionada: contexto.competenciaId,
    unidadeIdSolicitada: contexto.unidadeId,
  });

  const tipos = useQuery({
    queryKey: ["rel-ger", "tipos-unidade"],
    queryFn: listTiposUnidade,
    staleTime: 5 * 60_000,
  });
  const { data: rows = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["rel-ger", "unidades", preset, tipo, contexto.unidadeId],
    queryFn: () => listUnidadesGerencial(preset, tipo || null, contexto.unidadeId),
    staleTime: 60_000,
  });

  const totais = useMemo(
    () => ({
      total: rows.length,
      profissionais: rows.reduce((a, r) => a + r.qtd_profissionais, 0),
      ativos: rows.reduce((a, r) => a + r.qtd_ativos, 0),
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
      "Unidades, lotados e ativos são o cadastro atual, sem retrato do mês anterior. " +
      "A comparação real é a presença nas folhas de frequência das duas competências, no mesmo escopo" +
      (comparativo.anterior ? "." : "; a competência do mês anterior não existe no sistema (sem base).");
    return {
      linhas: [
        ...compararLinhas([
          { rotulo: "Unidades listadas (cadastro atual)", atual: totais.total, anterior: null },
          { rotulo: "Profissionais lotados (cadastro atual)", atual: totais.profissionais, anterior: null },
          { rotulo: "Profissionais ativos (cadastro atual)", atual: totais.ativos, anterior: null },
        ]),
        ...presencas.linhas,
        ...linhasPresencaPorGrupo(
          comparativo.query.data.atuais,
          comparativo.query.data.anteriores,
          "unidade",
          rows.map((r) => r.nome),
        ),
      ],
      listas: presencas.listas,
      aviso,
    };
  }, [comparativoAtivo, comparativo.query.data, comparativo.anterior, totais, rows]);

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
    if (!guardExportacao()) return;
    if (comparativoAtivo && !comparativoExportavel) {
      toast.error("Aguarde o comparativo carregar para exportar junto.");
      return;
    }
    downloadCsvComComparativo(`unidades-${preset}-${contexto.arquivoContexto}`, rows, [
      { header: "Unidade", value: (r) => r.nome },
      { header: "Sigla", value: (r) => r.sigla ?? "" },
      { header: "Tipo", value: (r) => r.tipo_unidade ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "CNES", value: (r) => r.cnes ?? "" },
      { header: "CNPJ", value: (r) => r.cnpj ?? "" },
      { header: "Telefone", value: (r) => r.telefone ?? "" },
      { header: "E-mail", value: (r) => r.email_institucional ?? "" },
      { header: "Diretor/Responsável", value: (r) => r.responsavel_nome ?? "" },
      { header: "Distrito", value: (r) => r.distrito ?? "" },
      { header: "Município", value: (r) => r.municipio ?? "" },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
      { header: "Ativos", value: (r) => r.qtd_ativos },
    ], comparativoExportavel);
  }

  async function exportXlsx() {
    if (!guardExportacao()) return;
    if (comparativoAtivo && !comparativoExportavel) {
      toast.error("Aguarde o comparativo carregar para exportar junto.");
      return;
    }
    setExportandoXlsx(true);
    try {
      downloadXlsxComComparativo(`unidades-${preset}-${contexto.arquivoContexto}`, rows, [
      { header: "Unidade", value: (r) => r.nome },
      { header: "Sigla", value: (r) => r.sigla ?? "" },
      { header: "Tipo", value: (r) => r.tipo_unidade ?? "" },
      { header: "Status", value: (r) => r.status },
      { header: "CNES", value: (r) => r.cnes ?? "" },
      { header: "CNPJ", value: (r) => r.cnpj ?? "" },
      { header: "Telefone", value: (r) => r.telefone ?? "" },
      { header: "E-mail", value: (r) => r.email_institucional ?? "" },
      { header: "Diretor/Responsável", value: (r) => r.responsavel_nome ?? "" },
      { header: "Distrito", value: (r) => r.distrito ?? "" },
      { header: "Município", value: (r) => r.municipio ?? "" },
      { header: "Profissionais", value: (r) => r.qtd_profissionais },
      { header: "Ativos", value: (r) => r.qtd_ativos },
      ], { sheetName: "Unidades", titulo: `Unidades · ${contexto.unidadeLabel} · ${contexto.competenciaFiltroLabel}` }, comparativoExportavel);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao gerar o XLSX.");
    } finally {
      setExportandoXlsx(false);
    }
  }

  function relatorioAbnt() {
    const porTipo = new Map<string, number>();
    for (const r of rows) {
      const k = r.tipo_unidade || "Sem tipo";
      porTipo.set(k, (porTipo.get(k) ?? 0) + 1);
    }
    const lacunas = [
      { label: "Sem diretor/responsável", valor: rows.filter((r) => !r.responsavel_nome).length },
      { label: "Sem CNES", valor: rows.filter((r) => !r.cnes).length },
      { label: "Sem CNPJ", valor: rows.filter((r) => !r.cnpj).length },
      { label: "Sem telefone", valor: rows.filter((r) => !r.telefone).length },
      { label: "Sem e-mail", valor: rows.filter((r) => !r.email_institucional).length },
    ];
    return {
      arquivo: `relatorio-unidades-${preset}`,
      titulo: "Relatório Gerencial de Unidades de Saúde",
      subtitulo: `Visão: ${PRESETS.find((p) => p.value === preset)?.label ?? "Todas"}`,
      orientacao: "landscape" as const,
      filtros: [
        { label: "Visão", valor: PRESETS.find((p) => p.value === preset)?.label ?? "—" },
        { label: "Tipo de unidade", valor: tipo || "Todos" },
        { label: "Unidade", valor: contexto.unidadeLabel },
        { label: "Competência de frequência (referência)", valor: contexto.competenciaLabel },
      ],
      kpis: [
        { label: "Unidades listadas", valor: totais.total },
        { label: "Profissionais lotados", valor: totais.profissionais },
        { label: "Profissionais ativos", valor: totais.ativos },
        { label: "Lacunas cadastrais", valor: lacunas.reduce((a, l) => a + l.valor, 0) },
      ],
      graficos: [
        {
          tipo: "rosca" as const,
          titulo: "2 Composição por tipo de unidade",
          dados: Array.from(porTipo, ([label, valor]) => ({ label, valor })),
          limite: 6,
        },
        {
          tipo: "barras" as const,
          titulo: "2.1 Lotação por unidade (10 maiores)",
          dados: rows.map((r) => ({ label: r.sigla || r.nome, valor: r.qtd_profissionais })),
          limite: 10,
        },
        { tipo: "barras" as const, titulo: "2.2 Lacunas cadastrais", dados: lacunas },
      ],
      colunas: [
        { header: "Unidade", value: (r: (typeof rows)[number]) => r.nome },
        { header: "Sigla", value: (r: (typeof rows)[number]) => r.sigla },
        { header: "Tipo", value: (r: (typeof rows)[number]) => r.tipo_unidade },
        { header: "CNES", value: (r: (typeof rows)[number]) => r.cnes },
        { header: "CNPJ", value: (r: (typeof rows)[number]) => r.cnpj },
        { header: "Diretor(a)", value: (r: (typeof rows)[number]) => r.responsavel_nome },
        { header: "Telefone", value: (r: (typeof rows)[number]) => r.telefone },
        { header: "Status", value: (r: (typeof rows)[number]) => r.status },
        {
          header: "Prof.",
          value: (r: (typeof rows)[number]) => r.qtd_profissionais,
          align: "right" as const,
        },
        {
          header: "Ativos",
          value: (r: (typeof rows)[number]) => r.qtd_ativos,
          align: "right" as const,
        },
      ],
      linhas: rows,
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
        "Lacunas cadastrais indicam campos obrigatórios ausentes para fins de habilitação e prestação de contas.",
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
      assinaturas: ["Coordenação de Atenção à Saúde", "Secretário(a) Municipal de Saúde"],
    };
  }

  return (
    <div className="space-y-4">
      <IntelligencePanel foco="unidades" titulo="Unidades" />
      <QueryFeedback error={isError || tipos.isError} onRetry={() => Promise.all([refetch(), tipos.refetch()])} label="as unidades e os tipos de unidade" />
      <Tabs value={preset} onValueChange={(v) => setPreset(v as UnidadePreset)}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          {PRESETS.map((p) => (
            <TabsTrigger key={p.value} value={p.value} className="text-xs">
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <FilterBar
        actions={
          <div className="flex flex-wrap gap-2">
            <BotaoCompararMesAnterior
              ativo={comparativoAtivo}
              onToggle={() => setComparativoAtivo((v) => !v)}
              disabled={isLoading}
            />
            <Button size="sm" variant="outline" onClick={exportCsv} disabled={!canExport || !rows.length} title={tituloSemPermissao}>
              <Download className="mr-1 h-4 w-4" /> CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exportXlsx()} disabled={!canExport || !rows.length || exportandoXlsx} title={tituloSemPermissao}>
              <Download className="mr-1 h-4 w-4" /> {exportandoXlsx ? "Gerando XLSX…" : "XLSX"}
            </Button>
            <BotaoRelatorioAbnt relatorio={relatorioAbnt} disabled={!rows.length} />
          </div>
        }
      >
        <FilterBar.Field label="Tipo de Unidade">
          <Select
            value={tipo || "__all__"}
            onValueChange={(v) => setTipo(v === "__all__" ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Todos os tipos</SelectItem>
              {(tipos.data ?? []).map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterBar.Field>
      </FilterBar>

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
        <KpiCard label="Unidades" value={totais.total} />
        <KpiCard label="Profissionais lotados" value={totais.profissionais} />
        <KpiCard label="Ativos" value={totais.ativos} tone="success" />
      </div>

      <div className="overflow-auto rounded-md border bg-card">
        <table className="w-full table-auto text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="p-2">Unidade</th>
              <th className="p-2">Tipo</th>
              <th className="p-2">Status</th>
              <th className="p-2">CNES</th>
              <th className="p-2">Telefone</th>
              <th className="p-2">Responsável</th>
              <th className="p-2 text-right">Profissionais</th>
              <th className="p-2 text-right">Ativos</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 5 }, (_, row) => (
                  <tr key={`loading-${row}`} className="border-t">
                    {Array.from({ length: 8 }, (_, column) => (
                      <td key={column} className="p-2">
                        <Skeleton className="h-4 w-full max-w-[180px]" />
                      </td>
                    ))}
                  </tr>
                ))}
            {!isLoading && !isError && rows.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <EmptyState title="Nenhuma unidade encontrada" description="Ajuste os filtros." />
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-2">
                  <div className="font-medium">{r.nome}</div>
                  {r.sigla && <div className="text-xs text-muted-foreground">{r.sigla}</div>}
                </td>
                <td className="p-2">{r.tipo_unidade ?? "—"}</td>
                <td className="p-2 text-xs">{r.status}</td>
                <td className="p-2 font-mono text-xs">{r.cnes ?? "—"}</td>
                <td className="p-2 text-xs">{r.telefone ?? "—"}</td>
                <td className="p-2 text-xs">{r.responsavel_nome ?? "—"}</td>
                <td className="p-2 text-right tabular-nums">{r.qtd_profissionais}</td>
                <td className="p-2 text-right tabular-nums">{r.qtd_ativos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
