import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { lerContingencia, registrarContingencia, descartarContingencia, type AlteracaoContingencia } from "@/lib/folha-contingencia-cache";

/** O banner só oferece rascunhos preexistentes quando o contexto foi carregado.
 * Novas edições durante a sessão não abrem o banner a cada tecla. */
export function useFolhaContingencia(chave: string | null, carregada: boolean) {
  const verificada = useRef<string | null>(null);
  const avisouFalha = useRef(false);
  const [recuperacao, setRecuperacao] = useState<{ chave: string; itens: AlteracaoContingencia[] } | null>(null);
  useEffect(() => {
    if (!chave) { verificada.current = null; setRecuperacao(null); return; }
    if (!carregada || verificada.current === chave) return;
    verificada.current = chave;
    setRecuperacao({ chave, itens: lerContingencia(chave) });
  }, [chave, carregada]);
  const registrar = useCallback((mudancas: Parameters<typeof registrarContingencia>[1]) => {
    if (!chave || !mudancas.length) return;
    if (!registrarContingencia(chave, mudancas) && !avisouFalha.current) {
      avisouFalha.current = true;
      toast.warning("A proteção local não está disponível neste navegador. Mantenha a página aberta até confirmar o salvamento.");
    }
  }, [chave]);
  const itens = recuperacao?.chave === chave ? recuperacao.itens : [];
  const atualizar = useCallback((itens: AlteracaoContingencia[]) => {
    if (chave) setRecuperacao({ chave, itens });
  }, [chave]);
  const descartar = useCallback(() => {
    if (!chave || !itens.length) return;
    if (!window.confirm("Descartar as alterações recuperáveis deste dispositivo?")) return;
    if (!descartarContingencia(chave, itens)) { toast.error("Não foi possível limpar o rascunho local."); return; }
    atualizar([]);
  }, [chave, itens, atualizar]);
  return { itens, registrar, atualizar, descartar };
}
