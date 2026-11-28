/** Browser storage is injected: this module is also safe to import during SSR. */
export type CampoLocal = { base: string | number; valor: string | number };
export type RascunhoFolha = {
  versao: 1;
  chave: string;
  atualizadoEm: number;
  linhas: Record<string, Record<string, CampoLocal>>;
};
export type LinhaLocal = { profissional_id: string; _dirty?: boolean };
export type ContextoContingencia = {
  usuarioId: string;
  tipo: "efetivos" | "contratados";
  competenciaId: string;
  unidadeId: string;
  setores: string[];
};
const PREFIXO = "hsm:folha-contingencia:v1:";
const proibidos = new Set(["profissional_id", "status", "status_linha", "_dirty"]);
const seguro = (campo: string) => !proibidos.has(campo) && !["__proto__", "constructor", "prototype"].includes(campo);

export function chaveContingencia(c: ContextoContingencia): string {
  return PREFIXO + JSON.stringify([c.usuarioId, c.tipo, c.competenciaId, c.unidadeId, [...new Set(c.setores)].sort()]);
}

export function lerContingencia(storage: Pick<Storage, "getItem">, chave: string): RascunhoFolha | null {
  try {
    const raw = storage.getItem(chave);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (d?.versao !== 1 || d.chave !== chave || !Number.isFinite(d.atualizadoEm) || !d.linhas || typeof d.linhas !== "object" || Array.isArray(d.linhas)) return null;
    for (const [id, campos] of Object.entries(d.linhas)) {
      if (!seguro(id) || !campos || typeof campos !== "object" || Array.isArray(campos)) return null;
      for (const [campo, patch] of Object.entries(campos)) {
        const p = patch as CampoLocal;
        if (!seguro(campo) || !p || !["string", "number"].includes(typeof p.base) || !["string", "number"].includes(typeof p.valor)) return null;
      }
    }
    return d as RascunhoFolha;
  } catch { return null; }
}

export function registrarAlteracoes<T extends LinhaLocal>(chave: string, anterior: Record<string, T>, proximo: Record<string, T>, existente: RascunhoFolha | null): RascunhoFolha {
  const linhas = { ...existente?.linhas };
  for (const [id, linha] of Object.entries(proximo)) {
    const antes = anterior[id];
    if (!antes || !linha._dirty) continue;
    const campos = { ...linhas[id] };
    for (const [campo, valor] of Object.entries(linha)) {
      const base = (antes as Record<string, unknown>)[campo];
      if (!seguro(campo) || (typeof valor !== "number" && typeof valor !== "string") || (typeof base !== "number" && typeof base !== "string") || valor === base) continue;
      campos[campo] = { base: campos[campo]?.base ?? base, valor };
    }
    if (Object.keys(campos).length) linhas[id] = campos;
  }
  return { versao: 1, chave, atualizadoEm: Date.now(), linhas };
}

/** Only remove values actually confirmed by the existing save flow. */
export function retirarConfirmadas<T extends LinhaLocal>(d: RascunhoFolha, atuais: Record<string, T>): RascunhoFolha {
  const linhas = { ...d.linhas };
  for (const [id, campos] of Object.entries(linhas)) {
    const atual = atuais[id];
    if (!atual || atual._dirty) continue;
    if (Object.entries(campos).every(([campo, p]) => String((atual as Record<string, unknown>)[campo]) === String(p.valor))) delete linhas[id];
  }
  return { ...d, linhas };
}

/** Restore only existing, editable rows whose server values have not changed. */
export function recuperarContingencia<T extends LinhaLocal>(d: RascunhoFolha, atuais: Record<string, T>, editavel: (id: string) => boolean) {
  const linhas = { ...atuais };
  const restantes = { ...d.linhas };
  let recuperadas = 0;
  let ignoradas = 0;
  for (const [id, campos] of Object.entries(d.linhas)) {
    const atual = atuais[id];
    if (!atual || atual._dirty || !editavel(id) || Object.entries(campos).some(([campo, p]) => {
      const v = String((atual as Record<string, unknown>)[campo]);
      return v !== String(p.base) && v !== String(p.valor);
    })) { ignoradas++; continue; }
    const patch = Object.fromEntries(Object.entries(campos).filter(([campo]) => seguro(campo)).map(([campo, p]) => [campo, p.valor]));
    linhas[id] = { ...atual, ...patch, _dirty: true };
    recuperadas++;
    delete restantes[id];
  }
  return { linhas, recuperadas, ignoradas, restantes: { ...d, linhas: restantes } };
}