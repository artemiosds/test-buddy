import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type MunicipioParametros = {
  dias_aviso_prazo_fechamento: number;
  limite_he_50: number | null;
  limite_he_100: number | null;
  limite_plantoes: number | null;
  mensagem_topo: string;
  permitir_envio_fora_prazo: boolean;
  /** Vigência da exceção (YYYY-MM-DD). Vazia = exceção antiga sem vigência. */
  permitir_envio_fora_prazo_ate: string | null;
  permitir_envio_fora_prazo_motivo: string | null;
};

export const DEFAULT_PARAMETROS: MunicipioParametros = {
  dias_aviso_prazo_fechamento: 5,
  limite_he_50: null,
  limite_he_100: null,
  limite_plantoes: null,
  mensagem_topo: "",
  permitir_envio_fora_prazo: false,
  permitir_envio_fora_prazo_ate: null,
  permitir_envio_fora_prazo_motivo: null,
};

function hojeLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function parseParametros(raw: unknown): MunicipioParametros {
  const p = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    dias_aviso_prazo_fechamento: num(p.dias_aviso_prazo_fechamento) ?? 5,
    limite_he_50: num(p.limite_he_50),
    limite_he_100: num(p.limite_he_100),
    limite_plantoes: num(p.limite_plantoes),
    mensagem_topo: typeof p.mensagem_topo === "string" ? p.mensagem_topo : "",
    // Exceção com vigência vencida volta a bloquear sozinha. Exceção antiga
    // sem vigência (anterior a 28/12/2026) continua valendo até ser desligada
    // ou regravada na tela de configuração, para não mudar regra em silêncio.
    permitir_envio_fora_prazo:
      p.permitir_envio_fora_prazo === true &&
      (typeof p.permitir_envio_fora_prazo_ate !== "string" ||
        !p.permitir_envio_fora_prazo_ate ||
        p.permitir_envio_fora_prazo_ate >= hojeLocal()),
    permitir_envio_fora_prazo_ate:
      typeof p.permitir_envio_fora_prazo_ate === "string" && p.permitir_envio_fora_prazo_ate
        ? p.permitir_envio_fora_prazo_ate
        : null,
    permitir_envio_fora_prazo_motivo:
      typeof p.permitir_envio_fora_prazo_motivo === "string" && p.permitir_envio_fora_prazo_motivo
        ? p.permitir_envio_fora_prazo_motivo
        : null,
  };
}

export function useMunicipioParametros() {
  return useQuery({
    queryKey: ["municipio-parametros"],
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async (): Promise<MunicipioParametros> => {
      const { data, error } = await supabase
        .from("municipio_config")
        .select("parametros")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) return DEFAULT_PARAMETROS;
      return parseParametros(data?.parametros);
    },
  });
}
