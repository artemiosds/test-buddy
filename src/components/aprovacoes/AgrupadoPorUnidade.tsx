import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared";
import { Building2, ChevronDown, ChevronRight, Files, Users, Clock3 } from "lucide-react";
import { formatarTempoEsperaReanalise } from "@/lib/review-queue";
import { AcoesFrequencia } from "./AcoesFrequencia";
import { situacaoConjunto, type AcoesHandlers, type FreqRow } from "./tipos";

/** Visão agrupada: um bloco recolhível por unidade. */
export function AgrupadoPorUnidade({
  rows,
  handlers,
  agora = Date.now(),
}: {
  rows: FreqRow[];
  handlers: AcoesHandlers;
  agora?: number;
}) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});

  const grupos = new Map<string, { nome: string; itens: FreqRow[] }>();
  for (const r of rows) {
    const u = r.competencia_unidades?.unidades;
    const id = u?.id ?? "sem-unidade";
    if (!grupos.has(id)) grupos.set(id, { nome: u?.nome ?? "Sem unidade", itens: [] });
    grupos.get(id)!.itens.push(r);
  }
  const prioridadeDoGrupo = (itens: FreqRow[]) => itens
    .map((item) => item.reenvioEm ? Date.parse(item.reenvioEm) : Number.NaN)
    .filter(Number.isFinite)
    .reduce((maisAntiga, atual) => Math.min(maisAntiga, atual), Number.POSITIVE_INFINITY);
  const lista = Array.from(grupos.entries()).sort((a, b) => {
    const prioridadeA = prioridadeDoGrupo(a[1].itens);
    const prioridadeB = prioridadeDoGrupo(b[1].itens);
    if (Number.isFinite(prioridadeA) && Number.isFinite(prioridadeB)) return prioridadeA - prioridadeB;
    if (Number.isFinite(prioridadeA)) return -1;
    if (Number.isFinite(prioridadeB)) return 1;
    return a[1].nome.localeCompare(b[1].nome, "pt-BR");
  });

  return (
    <section aria-label="Folhas agrupadas por unidade" className="min-w-0 space-y-3 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]">
      {lista.map(([id, g]) => {
        const aberto = abertos[id] ?? false;
        const profissionais = g.itens.reduce((acc, r) => acc + (r.total_profissionais ?? 0), 0);
        const situacao = situacaoConjunto(g.itens);
        const reenvios = g.itens.filter((item) => !!item.reenvioEm);
        const primeiroReenvio = reenvios.map((item) => item.reenvioEm!)
          .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
        return (
          <article
            key={id}
            className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition-colors hover:border-primary/25"
          >
            <button
              type="button"
              aria-expanded={aberto}
              onClick={() => setAbertos((p) => ({ ...p, [id]: !aberto }))}
              className="flex w-full flex-col gap-3 p-4 text-left transition-colors hover:bg-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Building2 className="h-5 w-5" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate font-semibold text-foreground">{g.nome}</span>
                  <span className="text-xs text-muted-foreground">
                    {g.itens.length} envio{g.itens.length === 1 ? "" : "s"} nesta unidade
                  </span>
                </span>
                {aberto ? (
                  <ChevronDown className="ml-1 h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="ml-1 h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-[52px] sm:pl-0">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                  <Files className="h-3.5 w-3.5" />
                  {g.itens.length} folha{g.itens.length === 1 ? "" : "s"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                  <Users className="h-3.5 w-3.5" />
                  {profissionais} profissionais
                </span>
                <Badge variant="outline" className={`rounded-lg px-2.5 py-1 text-[11px] ${situacao.className}`}>
                  {situacao.label}
                </Badge>
                {primeiroReenvio && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Clock3 className="h-3.5 w-3.5" />
                    {reenvios.length} reanálise(s) · {formatarTempoEsperaReanalise(primeiroReenvio, agora)}
                  </span>
                )}
              </div>
            </button>

            {aberto && (
              <div className="border-t border-border/70 bg-muted/[0.12]">
                <div className="divide-y divide-border/60">
                  {g.itens.map((r) => (
                    <div
                      key={r.id}
                      className="flex min-w-0 flex-col gap-3 px-4 py-4 transition-colors hover:bg-background/70 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="flex min-w-0 flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="rounded-md capitalize">{r.tipo}</Badge>
                          {r.consolidado && (
                            <Badge variant="secondary" className="rounded-md text-[10px]">
                              Envio consolidado da unidade
                            </Badge>
                          )}
                          <StatusBadge domain="frequencia" value={r.status} />
                          {r.reenvioEm && (
                            <Badge variant="outline" className="rounded-md border-amber-500/30 bg-amber-500/[0.06] text-amber-700 dark:text-amber-300">
                              Reenvio · aguardando RH {formatarTempoEsperaReanalise(r.reenvioEm, agora)}
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {r.setores?.nome && <span>Setor: {r.setores.nome}</span>}
                          <span>
                            {r.total_profissionais ?? 0} profissionais
                            {r.consolidado ? ` · ${r.total_setores ?? 0} setores` : ""}
                          </span>
                        </div>
                      </div>
                      <div className="min-w-0 border-t border-border/50 pt-2 sm:shrink-0 sm:border-0 sm:pt-0">
                        <AcoesFrequencia r={r} h={handlers} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

export default AgrupadoPorUnidade;
