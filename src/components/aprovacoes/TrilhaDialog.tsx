import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { EmptyState, StatusBadge } from "@/components/shared";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function TrilhaDialog({ freqId, open, onClose }: { freqId: string | null; open: boolean; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ["frequencia-aprovacoes", freqId],
    enabled: !!freqId,
    queryFn: async () => {
      const { data: hist, error: hErr } = await supabase
        .from("frequencia_historico")
        .select(
          "id, acao, status_anterior, status_novo, justificativa, created_at, executado_por, executado_nome, executado_perfil",
        )
        .eq("frequencia_id", freqId!)
        .order("created_at", { ascending: false });
      
      if (hErr) throw hErr;

      // Legado (opcional - compatibilidade se houver registros antigos)
      const { data: aprov, error: aErr } = await supabase
        .from("frequencia_aprovacoes")
        .select(
          "id, acao, status_anterior, status_novo, observacoes, created_at, executado_por, usuarios:executado_por(nome_completo)",
        )
        .eq("frequencia_id", freqId!)
        .order("created_at", { ascending: false });
      
      if (aErr) throw aErr;

      const results = [
        ...(hist ?? []).map(h => ({
          id: h.id,
          acao: h.acao,
          status_anterior: h.status_anterior,
          status_novo: h.status_novo,
          observacoes: h.justificativa,
          created_at: h.created_at,
          autor: h.executado_nome || "Usuário HSM",
          perfil: h.executado_perfil
        })),
        ...(aprov ?? []).map(a => ({
          id: a.id,
          acao: a.acao,
          status_anterior: a.status_anterior,
          status_novo: a.status_novo,
          observacoes: a.observacoes,
          created_at: a.created_at,
          autor: a.usuarios?.nome_completo || "Sistema",
          perfil: null
        }))
      ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      return results;
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] max-w-2xl overflow-hidden rounded-2xl border-border/70 p-4 shadow-2xl sm:w-[calc(100%-2rem)] sm:p-6">
        <DialogHeader className="mb-2 border-b border-border/60 pb-4">
          <DialogTitle>Trilha de auditoria</DialogTitle>
          <DialogDescription>Histórico de ações, perfis e justificativas.</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="p-4 text-sm text-muted-foreground">Carregando...</div>
        ) : !data?.length ? (
          <div className="p-2">
            <EmptyState title="Nenhum registro ainda." />
          </div>
        ) : (
          <ol className="custom-scrollbar max-h-[60vh] space-y-0 overflow-y-auto border-l pl-5 pr-2">
            {data.map((r) => (
              <li key={r.id} className="relative pb-5 last:pb-0">
                <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-foreground">{r.acao}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {new Date(r.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {r.autor} {r.perfil ? `(${r.perfil})` : ""}
                  </span>
                  <span className="opacity-40">|</span>
                  <span className="flex items-center gap-1">
                    <StatusBadge
                      domain="frequencia"
                      value={r.status_anterior}
                      className="h-4 px-1 text-[10px]"
                    />
                    <span>→</span>
                    <StatusBadge
                      domain="frequencia"
                      value={r.status_novo}
                      className="h-4 px-1 text-[10px]"
                    />
                  </span>
                </div>
                {r.observacoes && (
                  <div className="mt-2 whitespace-pre-wrap rounded-md border bg-muted/50 p-2.5 text-[13px] italic text-muted-foreground">
                    "{r.observacoes}"
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default TrilhaDialog;
