import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { normalizeNavigationSearch } from "@/lib/navigation-shortcuts";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Users,
  Building2,
  Network,
  Briefcase,
  Tag,
  GitBranch,
  BarChart3,
  Coins,
  ShieldCheck,
  Zap,
  FileSpreadsheet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BotaoRelatorioSalarialRapido } from "@/components/relatorios/BotaoRelatorioSalarialRapido";
import { useCurrentUser } from "@/hooks/use-permissions";
import { Route as RelatoriosGerenciaisRoute } from "./relatorios-gerenciais";

export const Route = createFileRoute("/_authenticated/relatorios-gerenciais/")({
  component: HubGerenciais,
});

type Card = { to: string; search?: any; title: string; desc: string; icon: LucideIcon };

const CARDS: Card[] = [
  {
    to: "/relatorios-gerenciais/profissionais",
    title: "Profissionais",
    desc: "Cadastro geral, por unidade/setor/cargo/função/vínculo, status e pendências cadastrais.",
    icon: Users,
  },
  {
    to: "/relatorios-gerenciais/unidades",
    title: "Unidades",
    desc: "Relação, por tipo, ativas/inativas, sem diretor/coordenador/telefone/CNES/CNPJ/email, lotação.",
    icon: Building2,
  },
  {
    to: "/relatorios-gerenciais/setores",
    title: "Setores",
    desc: "Relação, por unidade, sem coordenador, sem profissionais, com apenas 1 servidor, distribuição.",
    icon: Network,
  },
  {
    to: "/relatorios-gerenciais/cargos",
    title: "Cargos",
    desc: "Relação, quantidade por cargo, cargos sem profissionais, mais utilizados.",
    icon: Briefcase,
  },
  {
    to: "/relatorios-gerenciais/funcoes",
    title: "Funções",
    desc: "Relação, quantidade por função, funções sem profissionais.",
    icon: Tag,
  },
  {
    to: "/relatorios-gerenciais/estrutura",
    title: "Estrutura Organizacional",
    desc: "Organograma Diretor → Coordenador → Profissionais. Responsáveis por unidade e setor.",
    icon: GitBranch,
  },
  {
    to: "/relatorios-gerenciais/piso",
    title: "Piso da Enfermagem",
    desc: "Piso Efetivos/Contratados, comparativo entre meses, divergências, histórico e resumo financeiro.",
    icon: Coins,
  },
  {
    to: "/relatorios-gerenciais/auditoria",
    title: "Auditoria",
    desc: "Quem alterou cadastro, unidade, setor, cargo, função, usuário, importou/recalculou piso, excluiu.",
    icon: ShieldCheck,
  },
  {
    to: "/relatorios-gerenciais/geral-cargos",
    title: "Geral Cargos",
    desc: "Ativos e disponível para escala, quadro por unidade, cargos consolidados, seção médica e afastamentos.",
    icon: Zap,
  },
  {
    to: "/relatorios-gerenciais/planilha-geral-servidores",
    title: "Planilha Geral de Servidores",
    desc: "Planilha institucional em 6 abas: cargos, quantitativo por função/setor, afastados, valores salariais, valor folha e piso.",
    icon: FileSpreadsheet,
  },
  {
    to: "/relatorio-inteligente",
    search: { mode: "salarios" },
    title: "Dados Salariais",
    desc: "Salário base, bruto, líquido e demais rubricas cadastrais por profissional.",
    icon: Coins,
  },
];

function HubGerenciais() {
  const { data: user } = useCurrentUser();
  const isMaster = !!user?.is_master;
  const contexto = RelatoriosGerenciaisRoute.useSearch();
  const [busca, setBusca] = useState("");
  const cards = useMemo(() => CARDS.filter(card => normalizeNavigationSearch(`${card.title} ${card.desc}`).includes(normalizeNavigationSearch(busca))), [busca]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {isMaster 
            ? "A Secretaria conta com diversos módulos de controle gerencial." 
            : "A Unidade conta com módulos de controle gerencial adaptados ao seu escopo."}
        </p>
        <BotaoRelatorioSalarialRapido />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <Input aria-label="Buscar relatório gerencial" placeholder="O que você precisa consultar?" value={busca} onChange={event => setBusca(event.target.value)} className="max-w-md" />
        <Button type="button" variant="ghost" size="sm" onClick={() => setBusca("")}>Limpar busca</Button>
        <span className="text-xs text-muted-foreground">{cards.length} de {CARDS.length} módulos</span>
      </div>
      <p className="text-xs text-muted-foreground">Relatórios operacionais seguem a competência escolhida. Relatórios cadastrais representam os dados atuais; confira filtros, modelo e assinatura antes de emitir.</p>
      {!cards.length && <p role="status" className="rounded-lg border p-6 text-sm text-muted-foreground">Nenhum módulo encontrado. Tente outra descrição.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((c) => (
        <Link
          key={c.to}
          to={c.to}
          search={{ ...contexto, ...(c.search ?? {}) }}
          className="group rounded-lg border bg-card p-4 transition-colors hover:border-primary/60 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="mb-2 flex items-center gap-2">
            <c.icon className="h-5 w-5 text-primary" />
            <div className="font-semibold text-foreground">{c.title}</div>
          </div>
          <p className="text-sm text-muted-foreground">{c.desc}</p>
          <div className="mt-3 text-xs font-medium text-primary opacity-80 group-hover:opacity-100">
            Abrir →
          </div>
        </Link>
      ))}
      </div>
    </div>
  );
}
