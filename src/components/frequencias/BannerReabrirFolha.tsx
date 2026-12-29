import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ReabrirFolhaDialog } from "@/components/aprovacoes/ReabrirFolhaDialog";

/** Atalho no topo da folha aprovada para Master/Gestor reabrirem para retificação. */
export function BannerReabrirFolha({
  visivel,
  edicaoAdministrativa = false,
  frequenciaId,
  tipo,
  competenciaId,
  unidadeId,
  setorId,
}: {
  visivel: boolean;
  /** Texto apenas: o chamador já valida perfil, competência e permissão de edição. */
  edicaoAdministrativa?: boolean;
  frequenciaId?: string | null;
  tipo: "efetivos" | "contratados";
  competenciaId?: string | null;
  unidadeId?: string | null;
  setorId?: string | null;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const { data: idResolvido } = useQuery({
    queryKey: ["freq-id-reabrir", tipo, competenciaId, unidadeId, setorId ?? "geral"],
    enabled: visivel && !frequenciaId && !!competenciaId && !!unidadeId,
    queryFn: async () => {
      let q = supabase
        .from("frequencias")
        .select("id, competencia_unidades!inner(competencia_id, unidade_id)")
        .eq("tipo", tipo)
        .eq("competencia_unidades.competencia_id", competenciaId!)
        .eq("competencia_unidades.unidade_id", unidadeId!);
      q = setorId ? q.eq("setor_id", setorId) : q.is("setor_id", null);
      const { data } = await q.maybeSingle();
      return data?.id ?? null;
    },
  });
  const id = frequenciaId ?? idResolvido ?? null;
  if (!visivel || !id) return null;
  return (
    <>
      <div className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/[0.045] p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Lock className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-foreground">Folha aprovada</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {edicaoAdministrativa
                ? "Edição administrativa autorizada. Reabra a folha para realizar uma retificação."
                : "Esta folha está em modo somente leitura. A reabertura é necessária para retificar os dados."}
            </p>
          </div>
        </div>
        <Button size="sm" className="h-10 w-full shrink-0 rounded-xl sm:w-auto" onClick={() => setAberto(id)}>
          Reabrir folha aprovada
        </Button>
      </div>
      <ReabrirFolhaDialog freqId={aberto} onClose={() => setAberto(null)} />
    </>
  );
}
