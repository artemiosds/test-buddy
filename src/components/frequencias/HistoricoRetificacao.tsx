import { useQuery } from "@tanstack/react-query";
import { Clock3, History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { rotuloEventoRetificacao } from "@/lib/frequencia-retificacao";
import { extrairMotivosDevolucao } from "@/lib/devolucao-guiada";

const STATUS_EVENTOS_RETIFICACAO = [
  "devolvida",
  "com_pendencias",
  "enviada",
  "em_analise",
  "aprovada",
  "rejeitada",
] as const;

type EventoRetificacao = {
  id: string;
  frequencia_id: string;
  acao: string;
  status_anterior: string | null;
  status_novo: string;
  observacao: string | null;
  created_at: string;
  autor: string;
  perfil: string | null;
};

export function HistoricoRetificacao({ frequenciaIds }: { frequenciaIds: Array<string | null | undefined> }) {
  const ids = [...new Set(frequenciaIds.filter((id): id is string => Boolean(id)))].sort();

  const { data: eventos = [], isLoading, isError } = useQuery({
    queryKey: ["frequencia-historico-retificacao", ids],
    enabled: ids.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<EventoRetificacao[]> => {
      const { data: historico, error: historicoError } = await supabase
        .from("frequencia_historico")
        .select("id, frequencia_id, acao, status_anterior, status_novo, justificativa, created_at, executado_nome, executado_perfil")
        .in("frequencia_id", ids)
        .in("status_novo", [...STATUS_EVENTOS_RETIFICACAO])
        .order("created_at", { ascending: false });

      const eventosNovos: EventoRetificacao[] = (historico ?? []).map((item) => ({
        id: item.id,
        frequencia_id: item.frequencia_id,
        acao: item.acao,
        status_anterior: item.status_anterior,
        status_novo: item.status_novo,
        observacao: item.justificativa,
        created_at: item.created_at,
        autor: item.executado_nome || "Usuário HSM",
        perfil: item.executado_perfil,
      }));

      // Usa o histórico legado somente para folhas sem registro na tabela nova
      // ou quando a consulta nova não estiver disponível nesta implantação.
      const idsComHistoricoNovo = new Set(eventosNovos.map((item) => item.frequencia_id));
      const idsLegados = historicoError ? ids : ids.filter((id) => !idsComHistoricoNovo.has(id));
      let eventosLegados: EventoRetificacao[] = [];

      if (idsLegados.length) {
        const { data: legado, error: legadoError } = await supabase
          .from("frequencia_aprovacoes")
          .select("id, frequencia_id, acao, status_anterior, status_novo, observacoes, created_at, executado_por, usuarios:executado_por(nome_completo)")
          .in("frequencia_id", idsLegados)
          .in("status_novo", [...STATUS_EVENTOS_RETIFICACAO])
          .order("created_at", { ascending: false });

        if (legadoError) throw legadoError;

        eventosLegados = (legado ?? []).map((item: any) => ({
          id: item.id,
          frequencia_id: item.frequencia_id,
          acao: item.acao,
          status_anterior: item.status_anterior,
          status_novo: item.status_novo,
          observacao: item.observacoes,
          created_at: item.created_at,
          autor: item.usuarios?.nome_completo || "Sistema",
          perfil: null,
        }));
      }

      return [...eventosNovos, ...eventosLegados].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    },
  });

  const possuiEventoDevolucao = eventos.some((evento) =>
    ["devolvida", "com_pendencias"].includes(evento.status_novo),
  );
  // Devolução mais recente em destaque: é o que a unidade precisa corrigir
  // nesta tela, sem precisar procurar no histórico completo abaixo.
  const devolucaoMaisRecente = eventos.find((evento) =>
    ["devolvida", "com_pendencias"].includes(evento.status_novo),
  );
  const motivosMaisRecentes = extrairMotivosDevolucao(devolucaoMaisRecente?.observacao);
  if (!ids.length || (!isLoading && !possuiEventoDevolucao)) return null;

  return (
    <section className="rounded-2xl border border-border/60 bg-card/90 p-4 shadow-sm backdrop-blur sm:p-5" aria-label="Histórico da retificação da frequência">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300">
          <History className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Histórico da retificação</h2>
          <p className="text-xs text-muted-foreground">Devolução, reenvio e resultado da nova análise, com autor, data e justificativa.</p>
        </div>
      </div>

      {isLoading ? (
        <div className="h-16 animate-pulse rounded-xl bg-muted/50" role="status" aria-label="Carregando histórico" />
      ) : isError ? (
        <p role="status" className="rounded-xl border border-border/60 bg-muted/20 p-3 text-xs text-muted-foreground">
          Não foi possível carregar o histórico agora. A edição e o autosave permanecem disponíveis.
        </p>
      ) : (
        <>
        {devolucaoMaisRecente?.observacao && (
          <div role="alert" className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3">
            <p className="text-xs font-semibold text-foreground">
              O que corrigir nesta folha (devolução mais recente)
            </p>
            {motivosMaisRecentes.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {motivosMaisRecentes.map((motivo) => (
                  <span key={motivo} className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-100">
                    {motivo}
                  </span>
                ))}
              </div>
            )}
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
              {devolucaoMaisRecente.observacao}
            </p>
          </div>
        )}
        <ol className="max-h-64 space-y-3 overflow-y-auto pr-1">
          {eventos.map((evento) => (
            <li key={evento.id} className="rounded-xl border border-amber-500/15 bg-amber-500/[0.045] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground" title={evento.acao || undefined}>
                  {rotuloEventoRetificacao(evento.status_novo, evento.status_anterior)}
                </span>
                <time dateTime={evento.created_at} className="inline-flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                  <Clock3 className="h-3 w-3" />
                  {new Date(evento.created_at).toLocaleString("pt-BR")}
                </time>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{evento.autor}</span>
                {evento.perfil ? " · " + evento.perfil : ""}
              </p>
              {evento.observacao && (
                <p className="mt-2 whitespace-pre-wrap rounded-lg border border-border/50 bg-background/70 p-3 text-sm leading-relaxed text-foreground">
                  {evento.observacao}
                </p>
              )}
            </li>
          ))}
        </ol>
        </>
      )}
    </section>
  );
}

export default HistoricoRetificacao;
