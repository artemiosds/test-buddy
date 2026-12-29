import React from "react";
import { useAnalytics } from "@/hooks/use-analytics";
import { useUnitScope } from "@/hooks/use-unit-scope";
import { KpiCard, PageHeader } from "@/components/shared";
import { BotaoRelatorioAbnt } from "@/components/relatorios-gerenciais/botao-relatorio-abnt";
import { relatorioPainelAbnt } from "@/lib/painel-abnt";
import { CardAniversariantes } from "@/components/dashboard/CardAniversariantes";
import { CentralComandoWidget } from "@/components/dashboard/CentralComandoWidget";
import { PainelPrazosMes } from "@/components/dashboard/PainelPrazosMes";
import { AvisosUteisPerfil } from "@/components/dashboard/AvisosUteisPerfil";
import { useNavigate } from "@tanstack/react-router";

import { 
  Users, 
  UserCheck, 
  UserMinus, 
  Calendar,
  Building2,
  BarChart3,
  PieChart as PieIcon
} from "lucide-react";
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

const COLORS = [
  "#2563eb", // Royal Blue
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#6366f1", // Indigo
  "#ec4899", // Rose
  "#8b5cf6", // Violet
];

export function DashboardClassico() {
  const navigate = useNavigate();
  const irProfissionais = (situacao?: string) => navigate({ to: "/profissionais", search: (situacao ? { situacao } : {}) as never });
  const { unidadePadraoId, isGlobal, isMaster } = useUnitScope();
  const a = useAnalytics({ unidadeId: isGlobal ? undefined : unidadePadraoId });
  
  const status = a.statusBreakdown.data ?? {};
  // Regra institucional única (Total / Ativos / Disponível / Afastados).
  const kpis = a.kpisSituacao.data;
  const vinc = a.vinculoBreakdown.data;
  const unidadesTop = a.distribuicaoUnidade.data ?? [];
  const isLoading = a.summary.isLoading;
  const error = a.summary.error;

  const n = (v: number | undefined | null) => (v ?? 0).toLocaleString("pt-BR");
  
  const pieData = React.useMemo(() => {
    if (!vinc) return [];
    return Object.entries(vinc)
      .map(([name, value]) => ({ name, value }))
      .filter(i => i.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [vinc]);

  const barData = React.useMemo(() => {
    return unidadesTop.map(u => ({
      nome: u.sigla || u.nome.substring(0, 15),
      total: u.total
    }));
  }, [unidadesTop]);

  return (
    <div className="space-y-8 p-4 md:p-6 animate-in fade-in duration-500">
      <PageHeader 
        title="Central de Comando" 
        description="Ações prioritárias, andamento das folhas e panorama da rede em um só lugar."
        actions={
          <BotaoRelatorioAbnt
            label="Imprimir PDF (ABNT)"
            variant="outline"
            disabled={isLoading}
            relatorio={() =>
              relatorioPainelAbnt({
                arquivo: "visao-geral-sistema",
                titulo: "Visão Geral do Sistema",
                subtitulo: "Resumo dos principais indicadores de gestão",
                filtros: [{ label: "Escopo", valor: isGlobal ? "Rede completa" : "Unidade padrão" }],
                kpis: [
                  { label: "Total de Profissionais", valor: n(kpis.total) },
                  { label: "Ativos", valor: n(kpis.ativos) },
                  { label: "Disponível p/ Escala", valor: n(kpis.disponiveis) },
                  { label: "Afastados", valor: n(kpis.afastados) },
                  { label: "Unidades Ativas", valor: n(a.totalUnidades.data) },
                ],
                registros: kpis.total,
                blocos: [
                  {
                    titulo: "Profissionais por unidade",
                    head: ["Unidade", "Profissionais"],
                    body: unidadesTop.map((u) => [u.sigla ? `${u.sigla} — ${u.nome}` : u.nome, u.total]),
                    keepTogether: false,
                  },
                  {
                    titulo: "Distribuição por vínculo",
                    head: ["Vínculo", "Profissionais"],
                    body: pieData.map((p) => [p.name, p.value]),
                    keepTogether: true,
                  },
                  {
                    titulo: "Situação funcional",
                    head: ["Situação", "Profissionais"],
                    body: Object.entries(status).map(([k, v]) => [k, Number(v ?? 0)]),
                    keepTogether: true,
                  },
                ],
                graficos: [
                  {
                    tipo: "barras",
                    titulo: "Profissionais por unidade",
                    dados: barData.map((b) => ({ label: b.nome, valor: b.total })),
                    limite: 12,
                  },
                  {
                    tipo: "rosca",
                    titulo: "Distribuição por vínculo",
                    dados: pieData.map((p) => ({ label: p.name, valor: p.value })),
                  },
                ],
                notas: [
                  "Ativos = em exercício + férias + licença prêmio; Disponível para escala = somente exercício pleno.",
                ],
              })
            }
          />
        }
      />

      <AvisosUteisPerfil />
      <CentralComandoWidget />
      <PainelPrazosMes />
      <CardAniversariantes />

      <section aria-labelledby="panorama-profissionais" className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 id="panorama-profissionais" className="text-lg font-semibold tracking-tight text-foreground">
            Panorama de profissionais
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {isGlobal
              ? "Indicadores estruturais da rede completa, complementares à Central de Comando."
              : "Indicadores estruturais da unidade selecionada. A Central de Comando considera todas as unidades autorizadas no seu perfil."}
          </p>
        </div>

        {/* Cards de Indicadores */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard
          label="Total de Profissionais"
          value={n(kpis.total || a.totalProfessionals.data)}
          loading={a.totalProfessionals.isLoading || isLoading}
          icon={<Users className="h-4 w-4" />}
          onClick={() => irProfissionais()}
        />
        <KpiCard
          label="Ativos"
          value={n(kpis.ativos)}
          hint="Em exercício + férias + licença prêmio"
          loading={isLoading}
          tone="success"
          icon={<UserCheck className="h-4 w-4" />}
          onClick={() => irProfissionais("ativos")}
        />
        <KpiCard
          label="Disponível p/ Escala"
          value={n(kpis.disponiveis)}
          hint="Em exercício pleno hoje"
          loading={isLoading}
          iconTone="info"
          icon={<Calendar className="h-4 w-4" />}
          onClick={() => irProfissionais("disponivel")}
        />
        <KpiCard
          label="Afastados"
          value={n(kpis.afastados)}
          hint="Afastamentos e licenças legais"
          loading={isLoading}
          tone="warning"
          icon={<UserMinus className="h-4 w-4" />}
          onClick={() => irProfissionais("afastados")}
        />
        <KpiCard
          label="Unidades Ativas"
          value={n(a.totalUnidades.data)}
          loading={a.totalUnidades.isLoading}
          iconTone="info"
          icon={<Building2 className="h-4 w-4" />}
          onClick={() => navigate({ to: "/unidades" })}
        />
      </div>

      {/* Gráficos Principais */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Gráfico de Profissionais por Unidade - Apenas para Master/Global */}
        {isGlobal && barData.length > 0 && (
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Building2 className="h-5 w-5 text-primary" />
              <h3 className="font-semibold text-foreground">Top 5 Unidades (Profissionais)</h3>
            </div>
            <div className="h-80 w-full">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-muted-foreground animate-pulse">
                Carregando unidades...
              </div>
            ) : barData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground italic">
                Nenhuma unidade ativa encontrada
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} layout="vertical" margin={{ left: 20, right: 30, top: 10, bottom: 10 }}>
                  <defs>
                    <linearGradient id="barGradient" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.8} />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity={1} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} opacity={0.1} />
                  <XAxis type="number" hide />
                  <YAxis 
                    dataKey="nome" 
                    type="category" 
                    axisLine={false} 
                    tickLine={false} 
                    fontSize={12}
                    width={110}
                    tick={{ fill: 'currentColor', opacity: 0.7, fontWeight: 500 }}
                  />
                  <Tooltip 
                    cursor={{ fill: 'rgba(59, 130, 246, 0.05)' }}
                    formatter={(v: any) => [v, "Profissionais"]}
                    contentStyle={{ 
                      borderRadius: '16px', 
                      border: '1px solid var(--color-border)', 
                      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                      backgroundColor: 'var(--color-card)',
                      color: 'var(--color-foreground)'
                    }}
                    itemStyle={{ color: 'var(--color-primary)', fontWeight: 600 }}
                  />
                  <Bar 
                    dataKey="total" 
                    fill="url(#barGradient)" 
                    radius={[0, 8, 8, 0]} 
                    barSize={24}
                    animationDuration={1500}
                    label={{ 
                      position: 'right', 
                      fill: 'var(--color-primary)', 
                      fontSize: 12, 
                      fontWeight: 700,
                      offset: 8
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
            </div>
          </div>
        )}

        {/* Gráfico de Distribuição por Vínculo */}
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <PieIcon className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-foreground">Distribuição por Vínculo</h3>
          </div>
          <div className="h-80 w-full">
            {a.summary.isLoading ? (
              <div className="flex h-full items-center justify-center text-muted-foreground animate-pulse">
                Carregando dados...
              </div>
            ) : pieData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-muted-foreground italic">
                Nenhum dado de vínculo disponível
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="40%"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={4}
                    dataKey="value"
                    animationBegin={200}
                    animationDuration={1200}
                    labelLine={false}
                    label={({ cx, cy, midAngle, innerRadius, outerRadius, value }) => {
                      if (midAngle === undefined) return null;
                      const RADIAN = Math.PI / 180;
                      const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                      const x = cx + radius * Math.cos(-midAngle * RADIAN);
                      const y = cy + radius * Math.sin(-midAngle * RADIAN);
                      
                      return (
                        <text 
                          x={x} 
                          y={y} 
                          fill="white" 
                          textAnchor="middle" 
                          dominantBaseline="central"
                          fontSize={10}
                          fontWeight="bold"
                        >
                          {value}
                        </text>
                      );
                    }}
                  >
                    {pieData.map((entry, index) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={COLORS[index % COLORS.length]} 
                        stroke="var(--color-card)" 
                        strokeWidth={2}
                      />
                    ))}
                  </Pie>
                  <Tooltip 
                    formatter={(value: any) => [value, "Profissionais"]}
                    contentStyle={{ 
                      borderRadius: '16px', 
                      border: '1px solid var(--color-border)', 
                      boxShadow: '0 10px 25px -5px rgba(0,0,0,0.1)',
                      backgroundColor: 'var(--color-card)',
                      color: 'var(--color-foreground)'
                    }}
                  />
                  <Legend 
                    layout="horizontal" 
                    verticalAlign="bottom" 
                    align="center"
                    iconType="circle"
                    wrapperStyle={{ paddingTop: "20px" }}
                    formatter={(value, entry: any) => {
                      const { payload } = entry;
                      const total = pieData.reduce((acc, curr) => acc + curr.value, 0);
                      const percent = ((payload.value / total) * 100).toFixed(1);
                      return (
                        <span className="text-[11px] font-medium text-text-secondary">
                          <span className="text-foreground font-bold">{value}:</span> {payload.value} ({percent}%)
                        </span>
                      );
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
      </section>
    </div>
  );
}
