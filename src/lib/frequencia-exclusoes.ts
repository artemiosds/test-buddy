export function ehExclusaoAdministrativa(detalhes: unknown): boolean {
  return !!detalhes && typeof detalhes === "object" && !Array.isArray(detalhes) &&
    (detalhes as Record<string, unknown>).exclusao_administrativa_competencia === true;
}
export function detalhesComExclusaoAdministrativa(detalhes: unknown, motivo: string, usuarioId: string, em: string): Record<string, unknown> {
  const anterior = detalhes && typeof detalhes === "object" && !Array.isArray(detalhes)
    ? { ...(detalhes as Record<string, unknown>) } : detalhes == null ? {} : { detalhes_anteriores: detalhes };
  return { ...anterior, exclusao_administrativa_competencia: true, motivo_exclusao: motivo, exclusao_em: em, exclusao_por: usuarioId };
}
export function detalhesComRestauracaoAdministrativa(detalhes: unknown, usuarioId: string, em: string): Record<string, unknown> {
  const anterior = detalhes && typeof detalhes === "object" && !Array.isArray(detalhes)
    ? { ...(detalhes as Record<string, unknown>) } : detalhes == null ? {} : { detalhes_anteriores: detalhes };
  return { ...anterior, exclusao_administrativa_competencia: false, restauracao_em: em, restauracao_por: usuarioId };
}
/**
 * A folha de Contratados não possui coluna JSON de metadados. Para preservar a
 * mesma auditoria da folha de Efetivos sem alterar schema, o marcador de
 * exclusão administrativa é serializado em `justificativa_devolucao` enquanto
 * a linha está logicamente removida. A justificativa original é preservada e
 * devolvida na restauração.
 */
export type MarcadorExclusaoContratado = {
  exclusao_administrativa_competencia: true;
  motivo_exclusao: string;
  exclusao_em: string;
  exclusao_por: string;
  justificativa_original: string | null;
};

export function serializarMarcadorExclusaoContratado(
  motivo: string,
  justificativaOriginal: string | null,
  usuarioId: string,
  em: string,
): string {
  const marcador: MarcadorExclusaoContratado = {
    exclusao_administrativa_competencia: true,
    motivo_exclusao: motivo,
    exclusao_em: em,
    exclusao_por: usuarioId,
    justificativa_original: justificativaOriginal,
  };
  return JSON.stringify(marcador);
}

export function lerMarcadorExclusaoContratado(texto: unknown): MarcadorExclusaoContratado | null {
  if (typeof texto !== "string" || !texto.trim()) return null;
  try {
    const valor = JSON.parse(texto) as Record<string, unknown>;
    if (!valor || valor.exclusao_administrativa_competencia !== true) return null;
    return {
      exclusao_administrativa_competencia: true,
      motivo_exclusao: typeof valor.motivo_exclusao === "string" ? valor.motivo_exclusao : "",
      exclusao_em: typeof valor.exclusao_em === "string" ? valor.exclusao_em : "",
      exclusao_por: typeof valor.exclusao_por === "string" ? valor.exclusao_por : "",
      justificativa_original:
        typeof valor.justificativa_original === "string" ? valor.justificativa_original : null,
    };
  } catch {
    return null;
  }
}

const COMPETENCIAS_EDITAVEIS = new Set(["aberta"]);
const FOLHAS_EDITAVEIS = new Set(["rascunho", "com_pendencias", "rejeitada", "devolvida"]);
const STATUS_LINHA_BLOQUEADOS = new Set(["aprovada", "aprovado", "aprovadas", "arquivada"]);
const normalizarStatusExclusao = (status: unknown) => String(status ?? "").trim().toLowerCase();

export function podeAlterarExclusaoAdministrativa(statusCompetencia: string, statusFolha: string, statusLinha?: string | null): boolean {
  return COMPETENCIAS_EDITAVEIS.has(normalizarStatusExclusao(statusCompetencia)) &&
    FOLHAS_EDITAVEIS.has(normalizarStatusExclusao(statusFolha)) &&
    !STATUS_LINHA_BLOQUEADOS.has(normalizarStatusExclusao(statusLinha));
}
