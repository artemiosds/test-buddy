import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WorkforceDashboardDistributions, WorkforceDistributionItem } from "@/lib/workforce-dashboard";

type DistributionTarget =
  | "/relatorios-gerenciais/unidades"
  | "/gestao-pessoas/distribuicao-setor"
  | "/relatorios-gerenciais/profissionais";

function DistributionColumn({ title, description, items, to, linkLabel }: {
  title: string;
  description: string;
  items: WorkforceDistributionItem[];
  to: DistributionTarget;
  linkLabel: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.total));
  const visible = items.slice(0, 6);

  return (
    <section className="min-w-0 space-y-3" aria-label={title}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      {visible.length ? (
        <ol className="space-y-3">
          {visible.map((item) => (
            <li key={item.id} className="space-y-1">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">{item.total.toLocaleString("pt-BR")}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${item.label}: ${item.total} profissionais`}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${(item.total / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          Nenhum registro nesta dimensão no escopo atual.
        </p>
      )}
      {items.length > visible.length && <p className="text-xs text-muted-foreground">Exibindo 6 de {items.length} grupos.</p>}
          <Link
        to={to}
        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {linkLabel} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </section>
  );
}

export function PainelDistribuicaoRh({ data, loading, error, onRetry }: {
  data: WorkforceDashboardDistributions;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Distribuição cadastral atual</CardTitle>
        <CardDescription>
          Unidade e setor consideram profissionais com unidade definida. O vínculo vem do resumo cadastral no escopo permitido. Estes números não dependem da competência mensal selecionada.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="py-4 text-sm text-muted-foreground" aria-live="polite">Carregando distribuições cadastrais…</p>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3" role="alert">
            <p className="text-sm text-muted-foreground">Não foi possível carregar as distribuições cadastrais.</p>
            <button type="button" onClick={onRetry} className="text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            <DistributionColumn title="Por unidade" description={`${data.totalProfissionaisComUnidade.toLocaleString("pt-BR")} profissionais com unidade definida`} items={data.porUnidade} to="/relatorios-gerenciais/unidades" linkLabel="Consultar unidades" />
            <DistributionColumn title="Por setor" description="Setor é agrupamento complementar; “Sem setor” é informativo." items={data.porSetor} to="/gestao-pessoas/distribuicao-setor" linkLabel="Consultar distribuição" />
            <DistributionColumn title="Por vínculo" description="Contagem cadastral atual por vínculo." items={data.porVinculo} to="/relatorios-gerenciais/profissionais" linkLabel="Consultar profissionais" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
