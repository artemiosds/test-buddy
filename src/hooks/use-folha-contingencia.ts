import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { chaveContingencia, lerContingencia, registrarAlteracoes, retirarConfirmadas, recuperarContingencia, type ContextoContingencia, type LinhaLocal, type RascunhoFolha } from "@/lib/folha-contingencia-cache";

type Options<T extends LinhaLocal> = {
  contexto: ContextoContingencia;
  enabled: boolean;
  /** Permite registrar cópia local de linhas já carregadas durante refetch. */
  checkpointEnabled?: boolean;
  /** Libera restauração e reconciliação somente quando a consulta terminou. */
  ready: boolean;
  linhas: Record<string, T>;
  editavel: (id: string) => boolean;
  aplicar: (linhas: Record<string, T>) => void;
};

export function useFolhaContingencia<T extends LinhaLocal>(options: Options<T>) {
  const chave = options.contexto.usuarioId && options.contexto.competenciaId && options.contexto.unidadeId
    ? chaveContingencia(options.contexto) : "";
  const [draft, setDraft] = useState<RascunhoFolha | null>(null);
  const latest = useRef({ ...options, chave });
  latest.current = { ...options, chave };
  const avisado = useRef(false);

  const gravar = useCallback((d: RascunhoFolha) => {
    try {
      if (Object.keys(d.linhas).length) window.localStorage.setItem(d.chave, JSON.stringify(d));
      else window.localStorage.removeItem(d.chave);
      if (latest.current.chave === d.chave) setDraft(Object.keys(d.linhas).length ? d : null);
    } catch {
      if (!avisado.current) {
        avisado.current = true;
        toast.warning("A cópia de recuperação neste navegador está indisponível. O salvamento normal continua ativo.");
      }
    }
  }, []);

  useEffect(() => {
    setDraft(null);
    if (!chave) return;
    try { setDraft(lerContingencia(window.localStorage, chave)); } catch { /* Storage may be blocked. */ }
    const atualizar = (event: StorageEvent) => {
      if (event.key === chave) setDraft(lerContingencia(window.localStorage, chave));
    };
    window.addEventListener("storage", atualizar);
    return () => window.removeEventListener("storage", atualizar);
  }, [chave]);

  // Checkpoint runs synchronously from the existing edit handlers, before save.
  const checkpoint = useCallback((antes: Record<string, T>, depois: Record<string, T>) => {
    const o = latest.current;
    if (!o.chave || !o.enabled || !(o.checkpointEnabled ?? o.ready)) return;
    try {
      gravar(registrarAlteracoes(o.chave, antes, depois, lerContingencia(window.localStorage, o.chave)));
    } catch {
      if (!avisado.current) {
        avisado.current = true;
        toast.warning("Não foi possível criar a cópia local; o salvamento normal continua ativo.");
      }
    }
  }, [gravar]);

  useEffect(() => {
    if (!options.ready || !draft || draft.chave !== chave) return;
    const confirmado = retirarConfirmadas(draft, options.linhas);
    if (Object.keys(confirmado.linhas).length !== Object.keys(draft.linhas).length) gravar(confirmado);
  }, [options.linhas, options.ready, draft, chave, gravar]);

  const restaurar = useCallback(() => {
    const o = latest.current;
    if (!o.enabled || !o.ready || !o.chave) return;
    let d: RascunhoFolha | null = null;
    try { d = lerContingencia(window.localStorage, o.chave); } catch { return; }
    if (!d) return;
    const result = recuperarContingencia(d, o.linhas, o.editavel);
    if (result.recuperadas) {
      // Keep restored patches until the existing serial autosave confirms them.
      o.aplicar(result.linhas);
      toast.success(`${result.recuperadas} linha(s) recuperada(s) para salvamento.`);
    }
    if (result.ignoradas) toast.warning(`${result.ignoradas} linha(s) não recuperada(s): dados alterados ou edição bloqueada. A cópia foi preservada.`);
  }, []);

  const descartar = useCallback(() => {
    const o = latest.current;
    if (!o.chave || !window.confirm("Descartar somente a cópia de recuperação deste navegador? Os dados da folha não serão apagados.")) return;
    gravar({ versao: 1, chave: o.chave, atualizadoEm: Date.now(), linhas: {} });
  }, [gravar]);

  // Descarte já confirmado na própria tela (sem window.confirm).
  const descartarConfirmado = useCallback(() => {
    const o = latest.current;
    if (!o.chave) return;
    gravar({ versao: 1, chave: o.chave, atualizadoEm: Date.now(), linhas: {} });
  }, [gravar]);

  // Newly typed dirty values are already on screen: only offer recovery after reload.
  const pendentes = draft?.chave === chave ? Object.keys(draft.linhas).filter(id => !options.linhas[id]?._dirty).length : 0;
  return { checkpoint, restaurar, descartar, descartarConfirmado, pendentes, podeRestaurar: options.enabled && options.ready };
}