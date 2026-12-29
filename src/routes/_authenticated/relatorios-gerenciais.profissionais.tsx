import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { FilterBar } from "@/components/shared/FilterBar";
import { KpiCard } from "@/components/shared/KpiCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { QueryFeedback } from "@/components/shared/query-feedback";
import { Skeleton } from "@/components/ui/skeleton";
import type { CsvColumn } from "@/lib/csv-export";
import { useCompetenciasLookup } from "@/hooks/use-lookups";
import {
  BotaoCompararMesAnterior,
  PainelComparativoMesAnterior,
} from "@/components/relatorios/comparativo-mes-anterior";
import { compararLinhas } from "@/lib/comparativo-relatorios";
import { blocoAbntComparativo, compararPresencas } from "@/lib/comparativo-frequencias";
import {
  downloadCsvComComparativo,
  downloadXlsxComComparativo,
  useComparativoFrequencias,
} from "@/lib/comparativo-frequencias-busca";
import {
  listProfissionais,
  listProfissionaisCompleto,
  type ProfViewFilters,
  type ProfRow,
} from "@/lib/relatorios-gerenciais";
import {
  useSetoresLookup,
  useCargosLookup,
  useFuncoesLookup,
  useVinculosLookup,
} from "@/hooks/use-lookups";
import { IntelligencePanel } from "@/components/relatorios-gerenciais/intelligence-panel";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { useRelatoriosGerenciaisContexto } from "@/hooks/use-relatorios-gerenciais-contexto";
import { useCurrentUser, usePermissions } from "@/hooks/use-permissions";
import { cpfVisivel, nivelPrivacidade } from "@/lib/lgpd";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/profissionais")({ 
  component: RelatoriosProfissionaisGerencial,
});

const PRESETS: { value: NonNullable<ProfViewFilters["preset"]>; label: string; group: string }[] = [
  { value: "todos", label: "Cadastro Geral", group: "Geral" },
  { value: "ativos", label: "Ativos", group: "Status" },
  { value: "afastados", label: "Afastados", group: "Status" },
  { value: "ferias", label: "Em Férias", group: "Status" },
  { value: "licenciados", label: "Licenciados", group: "Status" },
  { value: "inativos", label: "Inativos", group: "Status" },
  { value: "sem_unidade", label: "Sem Lotação (unidade)", group: "Pendências" },
  { value: "sem_setor", label: "Sem Setor", group: "Pendências" },
  { value: "sem_cargo", label: "Sem Cargo", group: "Pendências" },
  { value: "sem_funcao", label: "Sem Função", group: "Pendências" },
  { value: "sem_matricula", label: "Sem Matrícula", group: "Pendências" },
  { value: "sem_cpf", label: "Sem CPF", group: "Dados Incompletos" },
  { value: "sem_telefone", label: "Sem Telefone", group: "Dados Incompletos" },
  { value: "sem_email", label: "Sem E-mail", group: "Dados Incompletos" },
  { value: "sem_nascimento", label: "Sem Data Nasc.", group: "Dados Incompletos" },
  { value: "sem_carga_horaria", label: "Sem Carga Horária", group: "Dados Incompletos" },
];

function RelatoriosProfissionaisGerencial() {
  const contexto = useRelatoriosGerenciaisContexto();
  const { has } = usePermissions();
  const { data: me } = useCurrentUser();
  const canExport = !!me?.is_master || has("relatorio.exportar");
  const nivel = nivelPrivacidade({ isMaster: !!me?.is_master, has });
  const [preset, setPreset] = useState<NonNullable<ProfViewFilters["preset"]>>("todos");
  const [q, setQ] = useState("");
  const [setorId, setSetorId] = useState<string>("");
  const [cargoId, setCargoId] = useState<string>("");
  const [funcaoId, setFuncaoId] = useState<string>("");
  const [vinculoId, setVinculoId] = useState<string>("");
  const [page, setPage] = useState(1);
  const [comparativoAtivo, setComparativoAtivo] = useState(false);
  const { data: competencias } = useCompetenciasLookup();
  const comparativo = useComparativoFrequencias({
    ativo: comparativoAtivo,
    competencias,
    competenciaIdSelecionada: contexto.competenciaId,
    unidadeIdSolicitada: contexto.unidadeId,
  });
  const pageSize = 50;

  const filters: ProfViewFilters = useMemo(
    () => ({
      preset,
      q: q || null,
      unidadeId: contexto.unidadeId,
      setorId: setorId || null,
      cargoId: cargoId || null,
      funcaoId: funcaoId || null,
      vinculoId: vinculoId || null,
    }),
    [preset, q, contexto.unidadeId, setorId, cargoId, funcaoId, vinculoId],
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["rel-ger-profs", filters, page],
    queryFn: () => listProfissionais(filters, page, pageSize),
    staleTime: 60_000,
  });

  const setores = useSetoresLookup({ unidadeId: contexto.unidadeId });
  const cargos = useCargosLookup();
  const funcoes = useFuncoesLookup();
  const vinculos = useVinculosLookup();

  const rows = data?.rows ?? [];
  const total = data?.count ?? 0;

  const comparativoDados = useMemo(() => {
    if (!comparativoAtivo || !comparativo.query.data) return null;
    const presencas = compararPresencas(
      comparativo.query.data.atuais,
      comparativo.query.data.anteriores,
    );
    const aviso =
      "O cadastro listado é o retrato atual (sem base do mês anterior) e os filtros de cadastro " +
      "da tela não se aplicam ao comparativo: ele compara quem consta nas folhas de frequência das " +
      "duas competências, no escopo de unidade permitido" +
      (comparativo.anterior ? "." : "; a competência do mês anterior não existe no sistema (sem base).");
    return {
      linhas: [
        ...compararLinhas([
          { rotulo: "Registros do cadastro (filtro atual)", atual: total, anterior: null },
        ]),
        ...presencas.linhas,
      ],
      listas: presencas.listas,
      aviso,
    };
  }, [comparativoAtivo, comparativo.query.data, comparativo.anterior, total]);

  const comparativoExportavel = comparativoDados
    ? {
        rotuloAtual: comparativo.rotuloAtual,
        rotuloAnterior: comparativo.rotuloAnterior,
        linhas: comparativoDados.linhas,
        listas: comparativoDados.listas,
        aviso: comparativoDados.aviso,
      }
    : null;

  const colunasExportacao: CsvColumn<ProfRow>[] = [
    { header: "Nome", value: (r) => r.nome_completo },
    { header: "CPF", value: (r) => cpfVisivel(r.cpf, nivel) },
    { header: "Matrícula", value: (r) => r.matricula ?? "" },
    { header: "Unidade", value: (r) => r.unidade_nome ?? "" },
    { header: "Setor", value: (r) => r.setor_nome ?? "" },
    { header: "Cargo", value: (r) => r.cargo_nome ?? "" },
    { header: "Função", value: (r) => r.funcao_nome ?? "" },
    { header: "Vínculo", value: (r) => r.vinculo_nome ?? "" },
    { header: "Status", value: (r) => r.status ?? "" },
    { header: "Telefone", value: (r) => r.telefone ?? "" },
    { header: "E-mail", value: (r) => r.email ?? "" },
  ];
  const [exportando, setExportando] = useState(false);

  async function exportarDados(formato: "csv" | "xlsx") {
    if (!canExport) {
      toast.error("Você não tem permissão para exportar relatórios.");
      return;
    }
    if (comparativoAtivo && !comparativoExportavel) {
      toast.error("Aguarde o comparativo carregar para exportar junto.");
      return;
    }
    setExportando(true);
    try {
      const full = await listProfissionaisCompleto(filters);
      const nome = `profissionais-${preset}-${contexto.arquivoContexto}`;
      if (formato === "csv") {
        downloadCsvComComparativo(nome, full.rows, colunasExportacao, comparativoExportavel);
      } else {
        downloadXlsxComComparativo(nome, full.rows, colunasExportacao, {
          sheetName: "Profissionais",
          titulo: `Profissionais · ${PRESETS.find((p) => p.value === preset)?.label ?? "Cadastro geral"} · ${contexto.unidadeLabel} · ${contexto.competenciaFiltroLabel}`,
        }, comparativoExportavel);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao preparar a exportação.");
    } finally {
      setExportando(false);
    }
  }

  async function relatorioAbnt() {
    const full = await listProfissionaisCompleto(filters);
    const linhas = full.rows;
    const contar = (get: (r: (typeof linhas)[number]) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const r of linhas) m.set(get(r) || "Não informado", (m.get(get(r) || "Não informado") ?? 0) + 1);
      return Array.from(m, ([label, valor]) => ({ label, valor }));
    };
    const pendencias = linhas.filter(
      (r) => !r.cpf || !r.matricula || !r.unidade_id || !r.cargo_id,
    ).length;
    return {
      arquivo: `relatorio-profissionais-${preset}`,
      titulo: "Relatório Gerencial de Profissionais",
      subtitulo: `Visão: ${PRESETS.find((p) => p.value === preset)?.label ?? "Cadastro Geral"}`,
      orientacao: "landscape" as const,
      filtros: [
        { label: "Visão", valor: PRESETS.find((p) => p.value === preset)?.label ?? "—" },
        { label: "Busca", valor: q || "todos" },
        { label: "Unidade", valor: contexto.unidadeLabel },
        { label: "Competência de frequência (referência)", valor: contexto.competenciaLabel },
        { label: "Setor", valor: setores.data?.find((s) => s.id === setorId)?.nome ?? "Todos" },
        { label: "Cargo", valor: cargos.data?.find((c) => c.id === cargoId)?.nome ?? "Todos" },
        { label: "Função", valor: funcoes.data?.find((f) => f.id === funcaoId)?.nome ?? "Todas" },
        { label: "Vínculo", valor: vinculos.data?.find((v) => v.id === vinculoId)?.nome ?? "Todos" },
      ],
      kpis: [
        { label: "Profissionais listados", valor: linhas.length },
        { label: "Unidades envolvidas", valor: new Set(linhas.map((r) => r.unidade_id)).size },
        { label: "Cargos distintos", valor: new Set(linhas.map((r) => r.cargo_id)).size },
        { label: "Com pendência cadastral", valor: pendencias },
      ],
      graficos: [
        {
          tipo: "barras" as const,
          titulo: "2 Distribuição por unidade (10 maiores)",
          dados: contar((r) => r.unidade_nome),
          limite: 10,
        },
        {
          tipo: "rosca" as const,
          titulo: "2.1 Composição por vínculo",
          dados: contar((r) => r.vinculo_nome),
          limite: 6,
        },
        {
          tipo: "barras" as const,
          titulo: "2.2 Cargos mais frequentes",
          dados: contar((r) => r.cargo_nome),
          limite: 8,
        },
      ],
      colunas: [
        { header: "Nome", value: (r: (typeof linhas)[number]) => r.nome_completo },
        { header: "Matrícula", value: (r: (typeof linhas)[number]) => r.matricula },
        { header: "Unidade", value: (r: (typeof linhas)[number]) => r.unidade_nome },
        { header: "Setor", value: (r: (typeof linhas)[number]) => r.setor_nome },
        { header: "Cargo", value: (r: (typeof linhas)[number]) => r.cargo_nome },
        { header: "Função", value: (r: (typeof linhas)[number]) => r.funcao_nome },
        { header: "Vínculo", value: (r: (typeof linhas)[number]) => r.vinculo_nome },
        { header: "Status", value: (r: (typeof linhas)[number]) => r.status },
      ],
      linhas,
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
        "Dados extraídos do cadastro funcional vigente na data de emissão.",
        "Pendência cadastral considera ausência de CPF, matrícula, unidade de lotação ou cargo.",
        ...(comparativoDados
          ? [
              `Comparativo com o mês anterior (${comparativo.rotuloAtual} x ${comparativo.rotuloAnterior}): ` +
                comparativoDados.listas
                  .map((l) => `${l.titulo.toLowerCase()} ${l.itens.length}`)
                  .join(", ") +
                " na folha de frequência (listas completas na tela e no Excel/CSV). Sem CPF no comparativo.",
            ]
          : []),
      ],
      assinaturas: ["Responsável pela Gestão de Pessoas", "Secretário(a) Municipal de Saúde"],
    };
  }

  const groups = Array.from(new Set(PRESETS.map((p) => p.group)));




  return (
    <div className="space-y-4">
      <IntelligencePanel foco="profissionais" titulo="Profissionais" />
      <QueryFeedback error={isError} onRetry={() => refetch()} label="profissionais" />
      <Tabs
        value={preset}
        onValueChange={(v) => {
          setPreset(v as typeof preset);
          setPage(1);
        }}
      >
        <TabsList className="flex h-auto flex-wrap gap-1">
          {PRESETS.map((p) => (
            <TabsTrigger key={p.value} value={p.value} className="text-xs">
              {p.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {groups.length > 1 && (
          <div className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
            Grupos: {groups.join(" · ")}
          </div>
        )}

        <TabsContent value={preset} className="mt-4 space-y-4">
          <FilterBar
            actions={
              <div className="flex flex-wrap gap-2">
                <BotaoCompararMesAnterior
                  ativo={comparativoAtivo}
                  onToggle={() => setComparativoAtivo((v) => !v)}
                  disabled={isLoading}
                />
                <Button size="sm" variant="outline" onClick={() => void exportarDados("csv")} disabled={!canExport || !total || exportando}>
                  <Download className="mr-1 h-4 w-4" /> CSV completo
                </Button>
                <Button size="sm" variant="outline" onClick={() => void exportarDados("xlsx")} disabled={!canExport || !total || exportando}>
                  <Download className="mr-1 h-4 w-4" /> XLSX
                </Button>
                <BotaoRelatorioAbnt relatorio={relatorioAbnt} disabled={!total} />
              </div>
            }
          >
            <FilterBar.Field label="Buscar (nome, CPF, matrícula)">
              <Input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Digite..."
              />
            </FilterBar.Field>
            <FilterBar.Field label="Setor">
              <Select
                value={setorId || "__all__"}
                onValueChange={(v) => {
                  setSetorId(v === "__all__" ? "" : v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todos os setores</SelectItem>
                  {(setores.data ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterBar.Field>
            <FilterBar.Field label="Cargo">
              <Select
                value={cargoId || "__all__"}
                onValueChange={(v) => {
                  setCargoId(v === "__all__" ? "" : v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todos os cargos</SelectItem>
                  {(cargos.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterBar.Field>
            <FilterBar.Field label="Função">
              <Select
                value={funcaoId || "__all__"}
                onValueChange={(v) => {
                  setFuncaoId(v === "__all__" ? "" : v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas as funções</SelectItem>
                  {(funcoes.data ?? []).map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterBar.Field>
            <FilterBar.Field label="Vínculo">
              <Select
                value={vinculoId || "__all__"}
                onValueChange={(v) => {
                  setVinculoId(v === "__all__" ? "" : v);
                  setPage(1);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todos os vínculos</SelectItem>
                  {(vinculos.data ?? []).map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.nome}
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
            <KpiCard label="Registros encontrados" value={total} />
            <KpiCard
              label="Página"
              value={`${page} de ${Math.max(1, Math.ceil(total / pageSize))}`}
            />
            <KpiCard
              label="Filtro atual"
              value={PRESETS.find((p) => p.value === preset)?.label ?? "—"}
            />
          </div>

          <div className="overflow-auto rounded-md border bg-card">
            <table className="w-full table-auto text-sm">
              <thead className="bg-muted/40 text-left">
                <tr>
                  <th className="p-2">Nome</th>
                  <th className="p-2">CPF</th>
                  <th className="p-2">Matrícula</th>
                  <th className="p-2">Unidade</th>
                  <th className="p-2">Setor</th>
                  <th className="p-2">Cargo</th>
                  <th className="p-2">Função</th>
                  <th className="p-2">Vínculo</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && Array.from({ length: 5 }, (_, row) => (
                  <tr key={`loading-${row}`} className="border-t">
                    {Array.from({ length: 9 }, (_, column) => (
                      <td key={column} className="p-2">
                        <Skeleton className="h-4 w-full max-w-[180px]" />
                      </td>
                    ))}
                  </tr>
                ))}
                {!isLoading && !isError && rows.length === 0 && (
                  <tr>
                    <td colSpan={9}>
                      <EmptyState
                        title="Nenhum profissional encontrado"
                        description="Ajuste os filtros ou selecione outra visão."
                      />
                    </td>
                  </tr>
                )}
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="p-2 font-medium">{r.nome_completo}</td>
                    <td className="p-2 font-mono text-xs">{cpfVisivel(r.cpf, nivel)}</td>
                    <td className="p-2 font-mono text-xs">{r.matricula ?? "—"}</td>
                    <td className="p-2">{r.unidade_nome ?? "—"}</td>
                    <td className="p-2">{r.setor_nome ?? "—"}</td>
                    <td className="p-2">{r.cargo_nome ?? "—"}</td>
                    <td className="p-2">{r.funcao_nome ?? "—"}</td>
                    <td className="p-2">{r.vinculo_nome ?? "—"}</td>
                    <td className="p-2 text-xs">{r.status ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              Mostrando {rows.length} de {total}
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page * pageSize >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
