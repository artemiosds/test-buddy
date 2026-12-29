import { AlertTriangle, ClipboardCheck, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarNumeroPtBr } from "@/lib/numero-ptbr";
import type { ResumoPreAprovacaoDados } from "@/lib/resumo-pre-aprovacao";

function Indicador({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border/60 bg-background px-3 py-2">
      <strong className="block text-lg font-semibold tabular-nums text-foreground">{formatarNumeroPtBr(value)}</strong>
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
    </div>
  );
}

export function ResumoPreAprovacao({
  resumo, loading, error, expectedTotal, onRetry,
}: {
  resumo?: ResumoPreAprovacaoDados;
  loading: boolean;
  error: boolean;
  expectedTotal: number;
  onRetry: () => void;
}) {
  return (
    <section aria-label="Pré-conferência da folha" className="space-y-3 rounded-xl border border-border/70 bg-card p-3">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ClipboardCheck className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Pré-conferência antes da aprovação</h3>
          <p className="text-[11px] text-muted-foreground">Quantidades calculadas diretamente dos lançamentos. Esta consulta não altera registros.</p>
        </div>
      </div>
      {loading ? (
        <div role="status" className="rounded-lg bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">Conferindo os lançamentos da folha…</div>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-3">
          <span className="text-xs text-destructive">Não foi possível carregar a pré-conferência. A aprovação permanece bloqueada até a consulta ser confirmada.</span>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Tentar novamente</Button>
        </div>
      ) : !resumo ? (
        <div role="status" className="rounded-lg bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">Aguardando os dados da pré-conferência…</div>
      ) : resumo.profissionais === 0 && expectedTotal > 0 ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-3">
          <span className="text-xs text-destructive">A folha informa {expectedTotal} profissionais, mas a consulta não retornou lançamentos. Confira a análise detalhada antes de decidir.</span>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Consultar novamente</Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Indicador label="Profissionais" value={resumo.profissionais} />
            <Indicador label="Dias trabalhados" value={resumo.diasTrabalhados} />
            <Indicador label="Faltas" value={resumo.faltas} />
            <Indicador label="Atestados" value={resumo.atestados} />
            <Indicador label="HE 50%" value={resumo.he50} />
            <Indicador label="HE 100%" value={resumo.he100} />
            <Indicador label="Adicional noturno" value={resumo.adicionalNoturno} />
            <Indicador label="Profissionais zerados" value={resumo.zerados} />
          </div>
          {resumo.zerados > 0 && (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              {resumo.zerados} profissional(is) está(ão) com todos os campos de lançamento zerados. Confira antes de aprovar.
            </p>
          )}
          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            O resumo apresenta quantidades. Não estima valores em reais para não substituir a memória de cálculo e as tarifas aplicáveis à competência.
          </p>
        </>
      )}
    </section>
  );
}
export default ResumoPreAprovacao;
