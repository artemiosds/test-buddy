import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { relatorioPainelAbnt } from "@/lib/painel-abnt";
import { blocosPdfCompletos } from "@/lib/pdf-blocos-completos";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared";
import { statusLabel } from "@/lib/status";
import { ConsolidacaoOficialPanel, type VisaoOficial } from "@/components/relatorios/consolidacao-oficial-panel";
import { AlertasComparativoPanel } from "@/components/relatorios/alertas-comparativo-panel";
import { AnalisesAvancadasPanel } from "@/components/relatorios/analises-avancadas-panel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getAggregatedFrequencies, type FrequenciaRow, type UserContext } from "@/lib/analytics-aggregations";
import { Download, FileBarChart, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { loadXlsxKit } from "@/lib/lazy-exports";
import { usePermissions, useCurrentUser } from "@/hooks/use-permissions";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { RelatoriosTabs } from "@/components/relatorios-tabs";
import { ComplianceRiscosPanel } from "@/components/relatorios/compliance-riscos-panel";
import { nivelPrivacidade } from "@/lib/lgpd";
import { gerarCertificado, linhasCertificadoPlanilha, registrarDownload } from "@/lib/fe-publica";
import type { Database } from "@/integrations/supabase/types";
import { useFrequencyRealtime } from "@/lib/realtime/frequency-realtime";
import { ModelosSalvosBar } from "@/components/relatorios/modelos-salvos-bar";
import {
  ajustarModeloAoEscopo,
  COLUNAS_RELATORIO_FREQUENCIAS,
  podeGerarModeloRelatorio,
  sanitizarConfiguracaoModelo,
  todasColunasRelatorio,
  type ColunaRelatorioId,
  type ConfiguracaoModeloRelatorio,
  type FormatoModeloRelatorio,
  type ModeloRelatorio,
} from "@/lib/relatorios-modelos";
import {
  BotaoCompararMesAnterior,
  PainelComparativoMesAnterior,
} from "@/components/relatorios/comparativo-mes-anterior";
import {
  competenciaAnteriorDe,
  formatarValorComparativo,
  formatarVariacaoPct,
  linhasExportacaoComparativo,
  rotuloCompetencia,
} from "@/lib/comparativo-relatorios";
import {
  compararFolhaMesAnterior,
  rotuloMudancaFolha,
  rotuloProfissionalFolha,
} from "@/lib/comparativo-piso-folha";

type TipoFolha = Database["public"]["Enums"]["tipo_frequencia"];

export const Route = createFileRoute("/_authenticated/relatorios")({ 
  
  component: RelatoriosPage,
});

const MES_LABEL = [
  "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
  "Jul", "Ago", "Set", "Out", "Nov", "Dez",
];

function RelatoriosPage() {
  const { has, isLoading: permLoading } = usePermissions();
  const { data: userCtx } = useCurrentUser();
  const isMaster = !!userCtx?.is_master;
  const canView = isMaster || has("relatorio.visualizar");
  const canExport = isMaster || has("relatorio.exportar");
  const nivel = nivelPrivacidade({ isMaster, has });

  const { unidadePadraoId, isLoading: scopeLoading, locked } = useUnitScope();


  const [competenciaId, setCompetenciaId] = useState<string>("all");
  const [unidadeId, setUnidadeId] = useState<string>("all");
  const [tipo, setTipo] = useState<TipoFolha | "all">("all");
  const [visao, setVisao] = useState<VisaoOficial>("consolidado");
  const [colunas, setColunas] = useState<ColunaRelatorioId[]>(todasColunasRelatorio);
  const [formatoModelo, setFormatoModelo] = useState<FormatoModeloRelatorio>("xlsx");
  const [geracaoPendente, setGeracaoPendente] = useState<ConfiguracaoModeloRelatorio | null>(null);
  const [compararAtivo, setCompararAtivo] = useState(false);

  // Efeito para sincronizar a unidadeId inicial com o escopo do usuário
  useMemo(() => {
    if (!scopeLoading && !isMaster && unidadePadraoId && unidadeId === "all") {
      setUnidadeId(unidadePadraoId);
    }
  }, [scopeLoading, isMaster, unidadePadraoId, unidadeId]);

  const { data: competencias } = useQuery({
    queryKey: ["rel-competencias"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("competencias")
        .select("id, ano, mes, status")
        .is("deleted_at", null)
        .order("ano", { ascending: false })
        .order("mes", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const { data: unidades } = useQuery({
    queryKey: ["rel-unidades"],
    queryFn: async () => {
      let query = supabase
        .from("unidades")
        .select("id, nome, sigla")
        .is("deleted_at", null);
      
      if (!isMaster && Array.isArray(userCtx?.unidades)) {
        query = query.in("id", userCtx.unidades);
      }
      
      const { data: units, error: unitsError } = await query.order("nome");
      if (unitsError) throw unitsError;
      return units ?? [];
    },
    enabled: canView,
  });

  const { data: summary, isLoading, isFetching } = useQuery({
    queryKey: ["rel-frequencias-aggregated", competenciaId, unidadeId, tipo],
    queryFn: () => getAggregatedFrequencies({ competenciaId, unidadeId, tipo }),
    enabled: canView,
  });

  useFrequencyRealtime({ 
    competenciaId: competenciaId === "all" ? undefined : competenciaId, 
    unidadeId: unidadeId === "all" ? undefined : unidadeId 
  });

  const linhas = summary?.linhas ?? [];

  const totais = useMemo(() => ({
    folhas: summary?.totalFolhas ?? 0,
    profissionais: summary?.totalProfissionais ?? 0,
    dias: summary?.totalDiasTrabalhados ?? 0,
    faltas: summary?.totalFaltas ?? 0,
    horas_extras: summary?.totalHorasExtras ?? 0,
    aprovadas: summary?.totalAprovadas ?? 0,
    pendentes: summary?.totalPendentes ?? 0,
  }), [summary]);

  const filtrosAtuais = { competenciaId, unidadeId, tipo };

  // Comparativo com o mês anterior (calendário): a consulta do mês
  // anterior só roda com o comparativo ligado e competência específica
  // selecionada, pela mesma função oficial e o mesmo escopo
  // (unidade/tipo) do relatório. Erro ou ausência não quebra o atual:
  // competência anterior inexistente ou sem folha no recorte é
  // declarada "sem base", nunca tratada como zero.
  const competenciaSelecionada =
    competenciaId === "all" ? null : (competencias?.find((c) => c.id === competenciaId) ?? null);
  const competenciaAnteriorInfo = competenciaSelecionada
    ? competenciaAnteriorDe(competenciaSelecionada.mes, competenciaSelecionada.ano)
    : null;
  const competenciaAnterior =
    competenciaAnteriorInfo && competencias
      ? (competencias.find(
          (c) => c.mes === competenciaAnteriorInfo.mes && c.ano === competenciaAnteriorInfo.ano,
        ) ?? null)
      : null;
  const {
    data: summaryAnterior,
    isLoading: comparativoLoading,
    isError: comparativoError,
    refetch: refetchComparativo,
  } = useQuery({
    queryKey: ["rel-frequencias-comparativo-anterior", competenciaAnterior?.id, unidadeId, tipo],
    queryFn: () =>
      getAggregatedFrequencies({ competenciaId: competenciaAnterior!.id, unidadeId, tipo }),
    enabled: canView && compararAtivo && !!competenciaAnterior,
  });
  const comparativoSemBase =
    compararAtivo &&
    !!competenciaSelecionada &&
    (!competenciaAnterior || (!!summaryAnterior && summaryAnterior.totalFolhas === 0));
  const comparativo =
    compararAtivo && competenciaSelecionada && competenciaAnteriorInfo && summary
      ? {
          rotuloAtual: rotuloCompetencia(competenciaSelecionada.mes, competenciaSelecionada.ano),
          rotuloAnterior: rotuloCompetencia(
            competenciaAnteriorInfo.mes,
            competenciaAnteriorInfo.ano,
          ),
          semBase: comparativoSemBase,
          resultado: compararFolhaMesAnterior(
            summary.oficial.linhas,
            comparativoSemBase || !summaryAnterior ? null : summaryAnterior.oficial.linhas,
            {
              folhas: totais.folhas,
              profissionais: totais.profissionais,
              dias: totais.dias,
              faltas: totais.faltas,
              horasExtras: totais.horas_extras,
              aprovadas: totais.aprovadas,
              pendentes: totais.pendentes,
            },
            comparativoSemBase || !summaryAnterior
              ? null
              : {
                  folhas: summaryAnterior.totalFolhas,
                  profissionais: summaryAnterior.totalProfissionais,
                  dias: summaryAnterior.totalDiasTrabalhados,
                  faltas: summaryAnterior.totalFaltas,
                  horasExtras: summaryAnterior.totalHorasExtras,
                  aprovadas: summaryAnterior.totalAprovadas,
                  pendentes: summaryAnterior.totalPendentes,
                },
          ),
        }
      : null;
  const listasComparativo = comparativo?.resultado.conjuntos.temAnterior
    ? [
        {
          titulo: "Entraram",
          itens: comparativo.resultado.conjuntos.entraram.map(rotuloProfissionalFolha),
          vazio: "Nenhum profissional novo nos lançamentos aprovados.",
        },
        {
          titulo: "Saíram",
          itens: comparativo.resultado.conjuntos.sairam.map(rotuloProfissionalFolha),
          vazio: "Nenhum profissional saiu dos lançamentos aprovados.",
        },
        {
          titulo: "Mudaram dias ou horas",
          itens: comparativo.resultado.conjuntos.mudaram.map((m) =>
            rotuloMudancaFolha(m.atual!, m.anterior!),
          ),
          vazio: "Nenhuma mudança de dias ou horas.",
        },
      ]
    : undefined;
  // Comparativo pronto para exportar junto (não inclui carregando/erro).
  const comparativoExportavel =
    comparativo && !comparativoLoading && !comparativoError ? comparativo : null;

  async function certificar(rows: unknown) {
    return gerarCertificado({
      conteudo: { filtros: filtrosAtuais, rows },
      usuario: {
        nome: userCtx?.nome_completo ?? "Usuário",
        identificador: userCtx?.email ?? "—",
      },
    });
  }

  function valoresLinha(l: (typeof linhas)[number]): Record<ColunaRelatorioId, string | number> {
    const c = l.competencia_unidade?.competencia;
    const u = l.competencia_unidade?.unidades;
    return {
      competencia: c ? `${String(c.mes).padStart(2, "0")}/${c.ano}` : "",
      unidade: u?.nome ?? "",
      sigla: u?.sigla ?? "",
      tipo: l.tipo === "contratados" ? "Contratados" : "Efetivos",
      status: statusLabel("frequencia", l.status),
      profissionais: l.total_profissionais ?? 0,
      dias: l.total_dias_trabalhados ?? 0,
      faltas: l.total_faltas ?? 0,
      horas_extras: l.total_horas_extras ?? 0,
    };
  }

  async function exportarCSV(colunasSel: ColunaRelatorioId[] = colunas) {
    if (compararAtivo && !comparativoExportavel)
      toast.warning("Comparativo não incluído: mês anterior carregando ou indisponível.");
    if (!linhas.length) {
      toast.error("Nada para exportar.");
      return;
    }
    const cols = COLUNAS_RELATORIO_FREQUENCIAS.filter((c) => colunasSel.includes(c.id));
    const header = cols.map((c) => c.label);
    const rows = linhas.map((l) => {
      const v = valoresLinha(l);
      return cols.map((c) => v[c.id]);
    });
    const linhasComparativoCsv = comparativoExportavel
      ? [
          [],
          [
            `Comparativo com o mês anterior — ${comparativoExportavel.rotuloAtual} x ${comparativoExportavel.rotuloAnterior}${comparativoExportavel.semBase ? " (sem base)" : ""}`,
          ],
          ...linhasExportacaoComparativo(
            comparativoExportavel.resultado.linhas,
            comparativoExportavel.rotuloAtual,
            comparativoExportavel.rotuloAnterior,
          ).map((l) => Object.values(l)),
          ...(listasComparativo ?? []).flatMap((lista) => [
            [],
            [`${lista.titulo} (${lista.itens.length})`],
            ...lista.itens.map((item) => [item]),
          ]),
        ]
      : [];
    const cert = await certificar([...rows, ...linhasComparativoCsv]);
    const csv = [header, ...rows, ...linhasComparativoCsv, ...linhasCertificadoPlanilha(cert)]
      .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio_frequencias_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    registrarDownload({
      relatorio: "relatorios.frequencias",
      formato: "csv",
      filtros: { ...filtrosAtuais, colunas: colunasSel, comparativoMesAnterior: !!comparativoExportavel },
      hash: cert.hash,
      registros: rows.length,
    });
    toast.success("Relatório exportado com certificado de fé pública.");
  }

  async function exportarXLSX(colunasSel: ColunaRelatorioId[] = colunas) {
    if (compararAtivo && !comparativoExportavel)
      toast.warning("Comparativo não incluído: mês anterior carregando ou indisponível.");
    if (!linhas.length) {
      toast.error("Nada para exportar.");
      return;
    }
    const { XLSX } = await loadXlsxKit();
    const cols = COLUNAS_RELATORIO_FREQUENCIAS.filter((c) => colunasSel.includes(c.id));
    const larguras: Record<ColunaRelatorioId, number> = {
      competencia: 12, unidade: 32, sigla: 10, tipo: 14, status: 16,
      profissionais: 14, dias: 16, faltas: 10, horas_extras: 14,
    };
    const data = linhas.map((l) => {
      const v = valoresLinha(l);
      return Object.fromEntries(cols.map((c) => [c.label, v[c.id]]));
    });
    const dadosComparativo = comparativoExportavel
      ? linhasExportacaoComparativo(
          comparativoExportavel.resultado.linhas,
          comparativoExportavel.rotuloAtual,
          comparativoExportavel.rotuloAnterior,
        )
      : null;
    const cert = await certificar(dadosComparativo ? [...data, ...dadosComparativo] : data);
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.sheet_add_aoa(ws, linhasCertificadoPlanilha(cert), { origin: -1 });
    ws["!cols"] = cols.map((c) => ({ wch: larguras[c.id] }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Frequências");
    if (dadosComparativo) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(dadosComparativo),
        "Comparativo mês anterior",
      );
      if (listasComparativo) {
        XLSX.utils.book_append_sheet(
          wb,
          XLSX.utils.json_to_sheet(
            listasComparativo.flatMap((lista) =>
              lista.itens.map((item) => ({ Lista: lista.titulo, Profissional: item })),
            ),
          ),
          "Entraram saíram mudaram",
        );
      }
    }
    XLSX.writeFile(wb, `relatorio_frequencias_${new Date().toISOString().slice(0, 10)}.xlsx`);
    registrarDownload({
      relatorio: "relatorios.frequencias",
      formato: "xlsx",
      filtros: { ...filtrosAtuais, colunas: colunasSel, comparativoMesAnterior: !!comparativoExportavel },
      hash: cert.hash,
      registros: data.length,
    });
    toast.success("Planilha exportada com certificado de fé pública.");
  }

  async function montarRelatorioAbntAtual() {
    return relatorioPainelAbnt({
      arquivo: `relatorios-secretaria-${competenciaId}`,
      titulo: "Relatórios (Secretaria) — Frequência oficial",
      subtitulo: competenciaId === "all" ? "Todas as competências" : `Competência ${(() => { const c = competencias?.find((x) => x.id === competenciaId); return c ? `${String(c.mes).padStart(2, "0")}/${c.ano}` : "—"; })()}`,
      orientacao: "landscape",
      filtros: [
        { label: "Visão", valor: visao === "consolidado" ? "Consolidado" : visao === "efetivos" ? "Efetivos" : "Contratados" },
        { label: "Unidade", valor: unidadeId === "all" ? "Todas" : unidades?.find((u) => u.id === unidadeId)?.nome ?? "—" },
        { label: "Fonte", valor: "Somente folhas aprovadas" },
      ],
      kpis: [
        { label: "Folhas", valor: String(totais.folhas) },
        { label: "Profissionais (aprovadas)", valor: String(totais.profissionais) },
        { label: "Dias trabalhados", valor: String(totais.dias) },
        { label: "Faltas", valor: String(totais.faltas) },
        { label: "Horas extras", valor: String(totais.horas_extras) },
        { label: "Aprovadas / Em análise", valor: `${totais.aprovadas} / ${totais.pendentes}` },
      ],
      blocos: [
        ...(await blocosPdfCompletos({ oficial: summary?.oficial, visao, competenciaId, unidadeId })),
        ...(comparativoExportavel
          ? [
              {
                titulo: `Comparativo com o mês anterior — ${comparativoExportavel.rotuloAtual} x ${comparativoExportavel.rotuloAnterior}${comparativoExportavel.semBase ? " (sem base)" : ""}`,
                nota: comparativoExportavel.semBase
                  ? "Mês anterior sem folha neste recorte — comparação sem base (ausência não é zero)."
                  : `Entraram ${comparativoExportavel.resultado.conjuntos.entraram.length} · Saíram ${comparativoExportavel.resultado.conjuntos.sairam.length} · Mudaram dias ou horas ${comparativoExportavel.resultado.conjuntos.mudaram.length} · Sem mudança ${comparativoExportavel.resultado.conjuntos.semMudanca} (listas no Excel/CSV).`,
                head: [
                  "Indicador",
                  comparativoExportavel.rotuloAtual,
                  comparativoExportavel.rotuloAnterior,
                  "Diferença",
                  "Variação",
                ],
                body: comparativoExportavel.resultado.linhas.map((l) => [
                  l.rotulo,
                  formatarValorComparativo(l.atual, l.formato),
                  l.anterior === null ? "sem base" : formatarValorComparativo(l.anterior, l.formato),
                  l.diferenca === null
                    ? "—"
                    : `${l.diferenca > 0 ? "+" : l.diferenca < 0 ? "−" : ""}${formatarValorComparativo(Math.abs(l.diferenca), l.formato)}`,
                  formatarVariacaoPct(l.variacaoPct),
                ]),
              },
            ]
          : []),
      ],
      notas: [
        "Frequência oficial: somente folhas aprovadas, cada profissional contado uma vez por unidade. HE total = HE 50% + HE 100% (em horas).",
        ...(compararAtivo && !comparativoExportavel
          ? ["Comparativo com o mês anterior não incluído neste PDF: mês anterior ainda carregando ou indisponível no momento da geração."]
          : []),
      ],
    });
  }

  async function gerarPdfAbntAtual() {
    if (!podeGerarModeloRelatorio({ isMaster, canExport })) {
      toast.error("Você não tem permissão para exportar relatórios.");
      return;
    }
    const cfg = await montarRelatorioAbntAtual();
    if (!cfg.linhas.length && !cfg.kpis?.length) {
      toast.error("Nada para exportar com os filtros do modelo.");
      return;
    }
    const { gerarRelatorioAbnt } = await import("@/lib/relatorio-abnt");
    await gerarRelatorioAbnt({
      ...cfg,
      emitidoPor: {
        nome: userCtx?.nome_completo ?? userCtx?.email ?? "Gestão Saúde",
        identificador: userCtx?.email ?? "—",
      },
    });
    toast.success("Relatório ABNT gerado a partir do modelo.");
  }

  const configAtualModelo: ConfiguracaoModeloRelatorio = {
    competenciaId,
    unidadeId,
    tipo,
    visao,
    formato: formatoModelo,
    colunas,
  };

  function aplicarModelo(modelo: ModeloRelatorio, gerar = false) {
    const sanitizada = sanitizarConfiguracaoModelo(modelo.configuracao);
    const { config, ajustes } = ajustarModeloAoEscopo(sanitizada, {
      isMaster,
      // Lista vazia = amplo (GESTOR sem restrição do MASTER): não corta nada.
      unidadesPermitidas: userCtx?.unidades?.length ? userCtx.unidades : null,
      unidadePadraoId,
      locked,
    });
    setCompetenciaId(config.competenciaId);
    setUnidadeId(config.unidadeId);
    setTipo(config.tipo);
    setVisao(config.visao);
    setColunas(config.colunas);
    setFormatoModelo(config.formato);
    ajustes.forEach((a) => toast.warning(a));
    if (!gerar) {
      toast.success(`Modelo "${modelo.nome}" aplicado.`);
      return;
    }
    if (!podeGerarModeloRelatorio({ isMaster, canExport })) {
      toast.error("Você não tem permissão para exportar relatórios.");
      return;
    }
    // Gera quando a consulta dos filtros do modelo terminar de carregar.
    setGeracaoPendente(config);
    toast.info(`Gerando "${modelo.nome}" com os dados atuais...`);
  }

  useEffect(() => {
    if (!geracaoPendente || isLoading || isFetching) return;
    if (
      competenciaId !== geracaoPendente.competenciaId ||
      unidadeId !== geracaoPendente.unidadeId ||
      tipo !== geracaoPendente.tipo
    ) {
      return;
    }
    const pendente = geracaoPendente;
    setGeracaoPendente(null);
    if (pendente.formato === "csv") void exportarCSV(pendente.colunas);
    else if (pendente.formato === "xlsx") void exportarXLSX(pendente.colunas);
    else void gerarPdfAbntAtual();
    // exportar*/gerarPdf leem o estado atual, já igual ao do modelo aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geracaoPendente, isLoading, isFetching, competenciaId, unidadeId, tipo]);

  function alternarColuna(id: ColunaRelatorioId) {
    setColunas((atual) => {
      if (atual.includes(id)) {
        if (atual.length === 1) {
          toast.warning("Mantenha pelo menos uma coluna na exportação.");
          return atual;
        }
        return atual.filter((c) => c !== id);
      }
      return COLUNAS_RELATORIO_FREQUENCIAS.map((c) => c.id).filter(
        (c) => c === id || atual.includes(c),
      );
    });
  }

  if (permLoading) return <div className="p-6 text-muted-foreground">Carregando...</div>;
  if (!canView) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold">Relatórios</h1>
        <p className="mt-2 text-muted-foreground">
          Você não tem permissão para visualizar relatórios.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <FileBarChart className="h-6 w-6 text-primary" /> {isMaster ? "Relatórios (Secretaria)" : "Relatórios (Unidade)"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isMaster 
              ? "Consolidado de frequências de toda a rede por competência, unidade e tipo de folha."
              : "Consolidado de frequências da sua unidade por competência e tipo de folha."}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <BotaoCompararMesAnterior
            ativo={compararAtivo}
            onToggle={() => setCompararAtivo((v) => !v)}
            disabled={competenciaId === "all"}
          />
          <BotaoRelatorioAbnt
            label="Imprimir PDF (ABNT)"
            variant="outline"
            disabled={isLoading || !summary?.oficial}
            relatorio={montarRelatorioAbntAtual}
          />
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => void exportarCSV()}
            disabled={!canExport || !linhas.length}
          >
            <Download className="mr-2 h-4 w-4" /> CSV
          </Button>
          <Button
            className="w-full sm:w-auto"
            onClick={() => void exportarXLSX()}
            disabled={!canExport || !linhas.length}
          >
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel (XLSX)
          </Button>
        </div>
      </div>

      <RelatoriosTabs />

      <ModelosSalvosBar
        usuarioId={userCtx?.id}
        isMaster={isMaster}
        canExport={canExport}
        configAtual={configAtualModelo}
        onFormatoChange={setFormatoModelo}
        onAplicar={(m) => aplicarModelo(m)}
        onGerar={(m) => aplicarModelo(m, true)}
      />

      <div className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Competência
          </label>
          <Select value={competenciaId} onValueChange={setCompetenciaId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {competencias?.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {MES_LABEL[c.mes - 1]}/{c.ano} — {c.status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Unidade</label>
          <Select value={unidadeId} onValueChange={setUnidadeId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!locked && <SelectItem value="all">Todas</SelectItem>}
              {unidades?.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.sigla ? `${u.sigla} — ` : ""}
                  {u.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Tipo de folha
          </label>
          <Select value={tipo} onValueChange={(v) => setTipo(v as TipoFolha | "all")}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="contratados">Contratados</SelectItem>
              <SelectItem value="efetivos">Efetivos</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <fieldset className="rounded-lg border bg-card p-4">
        <legend className="px-1 text-xs font-medium text-muted-foreground">
          Colunas da exportação (CSV/Excel)
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {COLUNAS_RELATORIO_FREQUENCIAS.map((c) => (
            <label key={c.id} className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
              <input
                type="checkbox"
                checked={colunas.includes(c.id)}
                onChange={() => alternarColuna(c.id)}
                className="h-4 w-4"
              />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <ComplianceRiscosPanel
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        nivel={nivel}
        enabled={canView}
      />

      <div className="grid gap-3 md:grid-cols-6">
        <Card label="Folhas" value={totais.folhas} />
        <Card label="Profissionais (aprovadas)" value={totais.profissionais} />
        <Card label="Dias trab. (aprovadas)" value={totais.dias} />
        <Card label="Faltas (aprovadas)" value={totais.faltas} />
        <Card label="Horas extras (aprovadas)" value={totais.horas_extras} />
        <Card label="Aprovadas / Em análise" value={`${totais.aprovadas} / ${totais.pendentes}`} />
      </div>

      {competenciaId === "all" ? (
        <p className="text-xs text-muted-foreground">
          Para comparar com o mês anterior, selecione uma competência específica.
        </p>
      ) : null}
      {comparativo ? (
        <PainelComparativoMesAnterior
          titulo="Comparativo com o mês anterior — Folha"
          rotuloAtual={comparativo.rotuloAtual}
          rotuloAnterior={comparativo.rotuloAnterior}
          linhas={comparativo.resultado.linhas}
          listas={listasComparativo}
          aviso={
            comparativo.semBase
              ? `Sem base: ${comparativo.rotuloAnterior} sem folha neste recorte (competência, unidade e tipo selecionados) — comparação não calculada (mês anterior ausente não é zero).`
              : "Mesmo recorte do relatório (unidade e tipo) nas duas competências; profissionais, dias e horas dos lançamentos aprovados."
          }
          loading={comparativoLoading}
          error={comparativoError}
          onRetry={() => void refetchComparativo()}
        />
      ) : null}

      <ConsolidacaoOficialPanel
        oficial={summary?.oficial}
        loading={isLoading}
        visao={visao}
        onVisaoChange={setVisao}
        arquivoBase={`relatorio-secretaria-${competenciaId}`}
      />
      <AlertasComparativoPanel
        oficial={summary?.oficial}
        visao={visao}
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        arquivoBase={`relatorio-secretaria-${competenciaId}`}
      />
      <AnalisesAvancadasPanel
        oficial={summary?.oficial}
        visao={visao}
        competenciaId={competenciaId}
        unidadeId={unidadeId}
        arquivoBase={`relatorio-secretaria-${competenciaId}`}
      />


      <div className="overflow-hidden rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Competência</th>
              <th className="px-3 py-2">Unidade</th>
              <th className="px-3 py-2">Tipo</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2 text-right">Prof.</th>
              <th className="px-3 py-2 text-right">Dias</th>
              <th className="px-3 py-2 text-right">Faltas</th>
              <th className="px-3 py-2 text-right">H. Extras</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  Carregando...
                </td>
              </tr>
            )}
            {!isLoading && !linhas.length && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  Nenhum registro encontrado.
                </td>
              </tr>
            )}
            {linhas.map((l) => {
              const c = l.competencia_unidade?.competencia;
              const u = l.competencia_unidade?.unidades;
              return (
                <tr key={l.id} className="border-t">
                  <td className="px-3 py-2">
                    {c ? `${String(c.mes).padStart(2, "0")}/${c.ano}` : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {u?.sigla ? <span className="text-muted-foreground">{u.sigla} · </span> : null}
                    {u?.nome ?? "—"}
                  </td>
                  <td className="px-3 py-2">
                    {l.tipo === "contratados" ? "Contratados" : "Efetivos"}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge domain="frequencia" value={l.status} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {l.total_profissionais ?? 0}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {l.total_dias_trabalhados ?? 0}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.total_faltas ?? 0}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.total_horas_extras ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Card({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
