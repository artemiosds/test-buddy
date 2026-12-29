import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared";
import { CalendarClock, ChevronLeft, ChevronRight, Paperclip } from "lucide-react";
import { AcoesFrequencia } from "./AcoesFrequencia";
import { competenciaCurta, type AcoesHandlers, type FreqRow } from "./tipos";
import { formatarTempoEsperaReanalise } from "@/lib/review-queue";

export const POR_PAGINA = 20;

function chaveAnexo(r: FreqRow) {
  const subtipo = r.tipo === "contratados" ? "contratados" : "efetivos";
  return r.setor_id
    ? `${r.competencia_unidade_id}:${subtipo}:${r.setor_id}`
    : `${r.competencia_unidade_id}:${subtipo}`;
}

function LinhaUnidade({ r, anexos }: { r: FreqRow; anexos: Record<string, number> | undefined }) {
  const qtd = anexos?.[chaveAnexo(r)] ?? 0;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">
          {r.competencia_unidades?.unidades?.nome ?? "—"}
        </span>
        {r.consolidado && (
          <Badge variant="secondary" className="rounded-md text-[10px]">
            Envio consolidado
          </Badge>
        )}
        {qtd > 0 && (
          <span
            className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground"
            title={`${qtd} documento(s) de justificativa anexado(s)`}
          >
            <Paperclip className="h-3 w-3" />
            {qtd}
          </span>
        )}
      </div>
      {r.setores?.nome && (
        <span className="w-fit max-w-full truncate rounded-md bg-primary/[0.06] px-2 py-0.5 text-[11px] text-muted-foreground">
          Setor: {r.setores.nome}
        </span>
      )}
    </div>
  );
}

/** Tabela (desktop) + cards (tablet/celular) com paginação de 20 em 20. */
export function TabelaAprovacoes({
  rows,
  pagina,
  onPagina,
  anexos,
  handlers,
  agora = Date.now(),
}: {
  rows: FreqRow[];
  pagina: number;
  onPagina: (p: number) => void;
  anexos: Record<string, number> | undefined;
  handlers: AcoesHandlers;
  agora?: number;
}) {
  const total = rows.length;
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const paginaAtual = Math.min(Math.max(1, pagina), totalPaginas);
  const inicio = (paginaAtual - 1) * POR_PAGINA;
  const visiveis = rows.slice(inicio, inicio + POR_PAGINA);

  return (
    <section aria-label="Folhas para análise" className="space-y-3">
      <div className="hidden overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm lg:block">
        <div role="region" aria-label="Tabela de folhas; use rolagem horizontal para consultar todas as colunas" tabIndex={0} className="max-h-[72vh] overflow-x-auto overflow-y-auto overscroll-contain overscroll-x-contain [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]">
          <table className="w-full min-w-[1050px] text-sm [border-collapse:separate] [border-spacing:0]">
            <thead className="sticky top-0 z-10 border-b border-border/70 bg-muted/95 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur-sm">
              <tr className="text-left">
                <th scope="col" className="px-4 py-3">Unidade / setor</th>
                <th scope="col" className="px-4 py-3">Competência</th>
                <th scope="col" className="px-4 py-3">Vínculo</th>
                <th scope="col" className="px-4 py-3 text-center">Profissionais</th>
                <th scope="col" className="px-4 py-3">Situação</th>
                <th scope="col" className="px-4 py-3">Envio / espera</th>
                <th scope="col" className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {visiveis.map((r) => (
                <tr
                  key={r.id}
                  className="transition-colors odd:bg-background even:bg-muted/[0.22] hover:bg-primary/[0.055]"
                >
                  <td className="max-w-[300px] px-4 py-3.5">
                    <LinhaUnidade r={r} anexos={anexos} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-medium text-foreground">
                    {competenciaCurta(
                      r.competencia_unidades?.competencias?.mes,
                      r.competencia_unidades?.competencias?.ano,
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge variant="outline" className="rounded-md capitalize">
                      {r.tipo}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-center font-semibold tabular-nums">
                    {r.total_profissionais ?? 0}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge domain="frequencia" value={r.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground">
                    {r.reenvioEm ? (
                      <div className="space-y-1">
                        <span className="block">{new Date(r.reenvioEm).toLocaleString("pt-BR")}</span>
                        <span className="block font-semibold text-amber-700 dark:text-amber-300">Aguardando RH {formatarTempoEsperaReanalise(r.reenvioEm, agora)}</span>
                      </div>
                    ) : r.data_envio ? new Date(r.data_envio).toLocaleString("pt-BR") : "—"}
                  </td>
                  <td className="px-4 py-3.5">
                    <AcoesFrequencia r={r} h={handlers} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-3 lg:hidden">
        {visiveis.map((r) => (
          <article
            key={r.id}
            className="rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-colors hover:border-primary/25"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <LinhaUnidade r={r} anexos={anexos} />
              </div>
              <StatusBadge domain="frequencia" value={r.status} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-muted/35 p-3 text-xs sm:grid-cols-4">
              <div className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Vínculo</span>
                <Badge variant="outline" className="capitalize">{r.tipo}</Badge>
              </div>
              <div className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Competência</span>
                <span className="block font-semibold text-foreground">
                  {competenciaCurta(
                    r.competencia_unidades?.competencias?.mes,
                    r.competencia_unidades?.competencias?.ano,
                  )}
                </span>
              </div>
              <div className="space-y-1">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Profissionais</span>
                <span className="block font-semibold tabular-nums text-foreground">{r.total_profissionais ?? 0}</span>
                {r.consolidado && <span className="text-muted-foreground">{r.total_setores ?? 0} setores</span>}
              </div>
              <div className="space-y-1">
                <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <CalendarClock className="h-3 w-3" /> {r.reenvioEm ? "Reenviada em" : "Enviada em"}
                </span>
                <span className="block text-foreground">
                  {r.reenvioEm ? new Date(r.reenvioEm).toLocaleDateString("pt-BR") : r.data_envio ? new Date(r.data_envio).toLocaleDateString("pt-BR") : "—"}
                </span>
                {r.reenvioEm && <span className="block font-semibold text-amber-700 dark:text-amber-300">Aguardando RH {formatarTempoEsperaReanalise(r.reenvioEm)}</span>}
              </div>
            </div>
            <div className="mt-3 border-t border-border/60 pt-3">
              <AcoesFrequencia r={r} h={handlers} />
            </div>
          </article>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5 shadow-sm">
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {total === 0 ? "0 registros" : `Exibindo ${inicio + 1}–${Math.min(inicio + POR_PAGINA, total)} de ${total} folhas`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-9 rounded-lg"
            disabled={paginaAtual <= 1}
            onClick={() => onPagina(paginaAtual - 1)}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            Anterior
          </Button>
          <span className="min-w-[104px] text-center text-xs font-medium tabular-nums text-muted-foreground">
            Página {paginaAtual} de {totalPaginas}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-9 rounded-lg"
            disabled={paginaAtual >= totalPaginas}
            onClick={() => onPagina(paginaAtual + 1)}
          >
            Próxima
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

export default TabelaAprovacoes;
