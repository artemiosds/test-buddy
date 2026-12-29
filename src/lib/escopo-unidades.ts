/**
 * Escopo de unidades — significado único, tipado.
 *
 * Antes, "lista de unidades vazia" tinha três significados opostos conforme
 * a tela: rede toda (sem filtro), nenhuma unidade (`in([])`) ou todas as
 * unidades carregadas no seletor. Isso liberava quem não tem vínculo em
 * algumas telas e trancava o GESTOR amplo em outras.
 *
 * Regra institucional (Artemio, 28/12/2026):
 * - MASTER (ou `acesso_todas_unidades`): GLOBAL — rede toda.
 * - GESTOR/ADMIN_SMS sem vínculo cadastrado: GLOBAL — amplo por padrão.
 * - Vínculo definido pelo MASTER restringe qualquer perfil, inclusive o
 *   GESTOR: UNIDADES, só as vinculadas.
 * - Demais perfis sem vínculo: NENHUMA — nunca "todas".
 * - Usuário ainda não carregado: NENHUMA (nenhuma consulta deve rodar
 *   antes de o contexto chegar; quem chama distingue o carregamento).
 */
export type EscopoUnidades =
  | { tipo: "GLOBAL" }
  | { tipo: "UNIDADES"; unidadeIds: string[] }
  | { tipo: "NENHUMA" };

export type UsuarioEscopo = {
  perfil_codigo?: string | null;
  is_master?: boolean | null;
  acesso_todas_unidades?: boolean | null;
  unidades?: readonly string[] | null;
};

function normalizarPerfilEscopo(codigo?: string | null): string {
  const c = String(codigo ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");
  if (c.includes("MASTER")) return "MASTER";
  if (c === "ADMINISTRADOR") return "GESTOR";
  return c;
}

export function resolverEscopoUnidades(
  usuario: UsuarioEscopo | null | undefined,
): EscopoUnidades {
  if (!usuario) return { tipo: "NENHUMA" };
  const perfil = normalizarPerfilEscopo(usuario.perfil_codigo);
  if (
    usuario.is_master === true ||
    perfil === "MASTER" ||
    usuario.acesso_todas_unidades === true
  ) {
    return { tipo: "GLOBAL" };
  }
  const vinculadas = Array.from(new Set((usuario.unidades ?? []).filter(Boolean)));
  if (vinculadas.length > 0) return { tipo: "UNIDADES", unidadeIds: vinculadas };
  if (perfil === "GESTOR" || perfil === "ADMIN_SMS") return { tipo: "GLOBAL" };
  return { tipo: "NENHUMA" };
}

/**
 * IDs para consumidores legados: `null` = GLOBAL (sem filtro de unidade),
 * lista = UNIDADES, `[]` = NENHUMA. Nunca interpretar `[]` como "todas".
 */
export function idsDoEscopo(escopo: EscopoUnidades): string[] | null {
  if (escopo.tipo === "GLOBAL") return null;
  if (escopo.tipo === "UNIDADES") return [...escopo.unidadeIds];
  return [];
}

export function unidadeDentroDoEscopo(
  escopo: EscopoUnidades,
  unidadeId: string | null | undefined,
): boolean {
  if (!unidadeId) return false;
  if (escopo.tipo === "GLOBAL") return true;
  if (escopo.tipo === "UNIDADES") return escopo.unidadeIds.includes(unidadeId);
  return false;
}

/**
 * Unidade solicitada (filtro/URL) intersectada com o escopo:
 * - sem solicitação: `null` (todas as permitidas);
 * - dentro do escopo: a própria;
 * - fora do escopo: `undefined` (recusar — não consultar outra unidade).
 */
export function intersectarUnidadeSolicitada(
  escopo: EscopoUnidades,
  unidadeId: string | null | undefined,
): string | null | undefined {
  if (!unidadeId) return null;
  return unidadeDentroDoEscopo(escopo, unidadeId) ? unidadeId : undefined;
}

type ConsultaFiltravel<Q> = {
  in: (coluna: string, valores: string[]) => Q;
  eq: (coluna: string, valor: string) => Q;
};

/**
 * Aplica o escopo a uma consulta PostgREST:
 * - GLOBAL: sem filtro;
 * - UNIDADES: `in(coluna, ids)`;
 * - NENHUMA: `in(coluna, [])` — zero linhas, nunca "sem filtro".
 * Com `unidadeSolicitada`, filtra só ela se estiver dentro do escopo;
 * fora do escopo, zero linhas.
 */
export function aplicarEscopoUnidades<Q>(
  query: Q,
  coluna: string,
  escopo: EscopoUnidades,
  unidadeSolicitada?: string | null,
): Q {
  const q = query as unknown as ConsultaFiltravel<Q>;
  if (unidadeSolicitada) {
    return unidadeDentroDoEscopo(escopo, unidadeSolicitada)
      ? q.eq(coluna, unidadeSolicitada)
      : q.in(coluna, []);
  }
  if (escopo.tipo === "GLOBAL") return query;
  if (escopo.tipo === "UNIDADES") return q.in(coluna, escopo.unidadeIds);
  return q.in(coluna, []);
}

export function rotuloEscopoUnidades(escopo: EscopoUnidades): string {
  if (escopo.tipo === "GLOBAL") return "Todas as unidades (acesso amplo)";
  if (escopo.tipo === "UNIDADES")
    return escopo.unidadeIds.length === 1
      ? "1 unidade vinculada"
      : `${escopo.unidadeIds.length} unidades vinculadas`;
  return "Nenhuma unidade vinculada";
}
