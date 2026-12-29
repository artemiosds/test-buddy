import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, GitCompareArrows, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatarNumeroPtBr } from "@/lib/numero-ptbr";
import type { ComparativoAprovacao, ProfissionalComparativo } from "@/lib/comparativo-aprovacao";

function Delta({ atual, anterior, sufixo }: { atual: number; anterior: number; sufixo: string }) {
  const diff = atual - anterior;
  if (diff === 0) return <span className="text-muted-foreground">igual ao mês anterior</span>;
  const Icone = diff > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={diff > 0 ? "text-amber-700 dark:text-amber-300" : "text-sky-700 dark:text-sky-300"}>
      <Icone className="mr-0.5 inline h-3.5 w-3.5" aria-hidden="true" />
      {diff > 0 ? "+" : "−"}{formatarNumeroPtBr(Math.abs(diff))} {sufixo} vs. mês anterior
    </span>
  );
}

/** Marcador do que mudou nesta pessoa: DIAS +2 / HORAS −3h, só quando mudou. */
function MarcadoresMudanca({ p }: { p: ProfissionalComparativo }) {
  if (!p.mudouDias && !p.mudouHoras) return null;
  const marcador = (rotulo: string, delta: number, sufixo: string) => (
    <span
      key={rotulo}
      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
        delta > 0
          ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
          : "bg-sky-500/15 text-sky-800 dark:text-sky-200"
      }`}
    >
      {rotulo} {delta > 0 ? "+" : "−"}{formatarNumeroPtBr(Math.abs(delta))}{sufixo}
    </span>
  );
  return (
    <span className="inline-flex flex-wrap gap-1">
      {p.mudouDias && marcador("DIAS", p.diasDelta ?? 0, "")}
      {p.mudouHoras && marcador("HORAS", p.horasDelta ?? 0, "h")}
    </span>
  );
}

type Grupo = "mudaram" | "entraram" | "sairam";

function Lista({
  titulo, itens, vazio, destaque,
}: {
  titulo: string;
  itens: ProfissionalComparativo[];
  vazio: string;
  destaque?: boolean;
}) {
  if (!itens.length) return <p className="text-xs text-muted-foreground">{vazio}</p>;
  return (
    <div>
      <h4 className="text-xs font-semibold text-foreground">{titulo} ({itens.length})</h4>
      <ul className="mt-1 max-h-52 space-y-1 overflow-y-auto pr-1">
        {itens.map((p) => (
          <li
            key={p.profissionalId}
            className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2 py-1.5 text-xs ${
              destaque
                ? "border border-amber-500/25 bg-amber-500/[0.07]"
                : "border border-border/50 bg-background/60"
            }`}
          >
            <span className="min-w-0 truncate font-medium text-foreground">
              {p.nome}{p.matricula ? <span className="font-normal text-muted-foreground"> · {p.matricula}</span> : null}
            </span>
            <span className="flex shrink-0 flex-wrap items-center gap-2 tabular-nums text-muted-foreground">
              <MarcadoresMudanca p={p} />
              <span>
                {p.diasAnterior !== null && p.diasAtual !== null
                  ? `${formatarNumeroPtBr(p.diasAnterior)} → ${formatarNumeroPtBr(p.diasAtual)} dias`
                  : p.diasAtual !== null
                    ? `${formatarNumeroPtBr(p.diasAtual)} dias neste mês`
                    : `${formatarNumeroPtBr(p.diasAnterior ?? 0)} dias no mês anterior`}
                {(p.horasAnterior ?? 0) !== (p.horasAtual ?? 0) && (
                  <> · horas {formatarNumeroPtBr(p.horasAnterior ?? 0)} → {formatarNumeroPtBr(p.horasAtual ?? 0)}</>
                )}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Comparativo informativo com a competência anterior da mesma unidade.
 * As diferenças vêm destacadas (quem mudou dias/horas marcado, maior
 * mudança primeiro) para o aprovador conferir antes de decidir.
 * Não bloqueia a aprovação: erro ou ausência do mês anterior só são avisados.
 */
export function ComparativoMesAnterior({
  comparativo, rotuloAnterior, loading, error, onRetry,
}: {
  comparativo?: ComparativoAprovacao;
  rotuloAnterior: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  // Aberto por padrão: a diferença é o que precisa ser visto na aprovação.
  const [aberto, setAberto] = useState(true);
  const [grupo, setGrupo] = useState<Grupo | "todas">("todas");
  const totalDiferencas = comparativo?.totalDiferencas ?? 0;
  const grupos: Array<{ id: Grupo | "todas"; rotulo: string; total: number }> = comparativo
    ? [
        { id: "todas", rotulo: "Todas as diferenças", total: totalDiferencas },
        { id: "mudaram", rotulo: "Mudaram dias/horas", total: comparativo.mudaram.length },
        { id: "entraram", rotulo: "Entraram", total: comparativo.entraram.length },
        { id: "sairam", rotulo: "Saíram", total: comparativo.sairam.length },
      ]
    : [];
  return (
    <section aria-label="Comparativo com o mês anterior" className="space-y-3 rounded-xl border border-border/70 bg-card p-3">
      <div className="flex items-start gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <GitCompareArrows className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Comparativo com {rotuloAnterior}</h3>
          <p className="text-[11px] text-muted-foreground">
            Quem entrou, saiu ou mudou dias/horas lançadas na mesma unidade. É conferência informativa e não bloqueia a aprovação.
          </p>
        </div>
      </div>
      {loading ? (
        <div role="status" className="rounded-lg bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">Comparando com o mês anterior…</div>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-3">
          <span className="text-xs text-amber-800 dark:text-amber-200">Não foi possível carregar o comparativo. A decisão continua liberada pela pré-conferência.</span>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Tentar novamente</Button>
        </div>
      ) : !comparativo || !comparativo.temAnterior ? (
        <p role="status" className="rounded-lg bg-muted/40 px-3 py-3 text-xs text-muted-foreground">
          Sem folha da mesma unidade/tipo em {rotuloAnterior} para comparar. Nada foi presumido sobre entradas e saídas.
        </p>
      ) : (
        <>
          {totalDiferencas > 0 ? (
            <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-100">
              {totalDiferencas} {totalDiferencas === 1 ? "diferença" : "diferenças"} vs. {rotuloAnterior}
              {comparativo.mudaram.length > 0 &&
                ` — ${comparativo.mudaram.length} ${comparativo.mudaram.length === 1 ? "profissional mudou" : "profissionais mudaram"} dias/horas (marcados abaixo, maior mudança primeiro)`}
              . Confira antes de decidir.
            </p>
          ) : (
            <p role="status" className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Nenhuma diferença de profissionais, dias ou horas vs. {rotuloAnterior}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([
              ["Entraram", comparativo.entraram.length],
              ["Saíram", comparativo.sairam.length],
              ["Mudaram dias/horas", comparativo.mudaram.length],
              ["Sem mudança", comparativo.semMudanca],
            ] as const).map(([label, value]) => (
              <div
                key={label}
                className={`rounded-lg border px-3 py-2 ${
                  label === "Mudaram dias/horas" && value > 0
                    ? "border-amber-500/40 bg-amber-500/[0.08]"
                    : "border-border/60 bg-background"
                }`}
              >
                <strong className="block text-lg font-semibold tabular-nums text-foreground">{formatarNumeroPtBr(value)}</strong>
                <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
          <p className="text-xs tabular-nums text-muted-foreground">
            Profissionais: {comparativo.totalAnterior} → {comparativo.totalAtual} · Dias: {formatarNumeroPtBr(comparativo.diasAnterior)} → {formatarNumeroPtBr(comparativo.diasAtual)}{" "}
            (<Delta atual={comparativo.diasAtual} anterior={comparativo.diasAnterior} sufixo="dias" />) · Horas lançadas (HE + adicional):{" "}
            {formatarNumeroPtBr(comparativo.horasAnterior)} → {formatarNumeroPtBr(comparativo.horasAtual)}{" "}
            (<Delta atual={comparativo.horasAtual} anterior={comparativo.horasAnterior} sufixo="h" />)
          </p>
          {totalDiferencas > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {grupos.map((g) => (
                  <Button
                    key={g.id}
                    type="button"
                    size="sm"
                    variant={grupo === g.id ? "default" : "outline"}
                    aria-pressed={grupo === g.id}
                    className="h-7 px-2 text-[11px]"
                    onClick={() => { setGrupo(g.id); setAberto(true); }}
                  >
                    {g.rotulo} ({g.total})
                  </Button>
                ))}
                <Button type="button" size="sm" variant="ghost" aria-expanded={aberto} className="h-7 px-2 text-[11px]" onClick={() => setAberto((v) => !v)}>
                  {aberto ? "Ocultar lista" : "Mostrar lista"}
                </Button>
              </div>
              {aberto && (
                <div className="space-y-3">
                  {(grupo === "todas" || grupo === "mudaram") && (
                    <Lista titulo="Mudaram dias/horas" itens={comparativo.mudaram} vazio="Nenhuma mudança de dias/horas." destaque />
                  )}
                  {(grupo === "todas" || grupo === "entraram") && (
                    <Lista titulo="Entraram" itens={comparativo.entraram} vazio="Ninguém novo nesta folha." />
                  )}
                  {(grupo === "todas" || grupo === "sairam") && (
                    <Lista titulo="Saíram" itens={comparativo.sairam} vazio="Ninguém saiu desta folha." />
                  )}
                </div>
              )}
            </>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            A carga horária semanal do cadastro é o valor atual e não tem retrato por mês nas linhas da folha; por isso a comparação de carga usa as horas lançadas (HE 50%, HE 100% e adicional noturno).
          </p>
        </>
      )}
    </section>
  );
}
export default ComparativoMesAnterior;
