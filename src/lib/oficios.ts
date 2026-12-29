/**
 * Controle de Ofícios simples (decisão do Artemio, 29/12/2026).
 *
 * Dois tipos:
 * - "secretaria": sequência geral única da secretaria inteira, sincronizada
 *   com todas as unidades — qualquer unidade/perfil autorizado emite e
 *   recebe o próximo número dessa sequência.
 * - "unidade": cada unidade tem a sua sequência interna, separada.
 *
 * Número só na emissão (rascunho não consome), sequência anual automática
 * (virada de ano volta a 001), cancelado nunca reutilizado. A escrita é
 * somente pelas RPCs transacionais do banco (migration
 * 20261229073000_controle_oficios_simples); aqui ficam os tipos, o acesso
 * de leitura e as regras puras de exibição/validação.
 */
import { supabase } from "@/integrations/supabase/client";
import { caixaAlta } from "@/lib/caixa-alta";

export type OficioTipo = "secretaria" | "unidade";
export type OficioSituacao = "rascunho" | "emitido" | "cancelado";
export type OficioAcompanhamento =
  | "aguardando_resposta"
  | "respondido"
  | "arquivado";

export type Oficio = {
  id: string;
  tipo: OficioTipo;
  secretaria_id: string | null;
  unidade_id: string | null;
  ano: number | null;
  numero: number | null;
  assunto: string;
  destinatario: string;
  observacao: string | null;
  situacao: OficioSituacao;
  acompanhamento: OficioAcompanhamento | null;
  prazo_resposta: string | null;
  respondido_em: string | null;
  created_by: string | null;
  created_at: string;
  emitido_em: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  /** Preenchidos pela RPC / pela tela a partir do cadastro de unidades. */
  unidade_nome?: string | null;
  unidade_sigla?: string | null;
  numero_formatado?: string | null;
};

export type OficioResumo = {
  ano: number;
  secretaria: {
    ultimo: number;
    proximo: number;
    emitidos: number;
    cancelados: number;
  };
  unidades: Array<{
    unidade_id: string;
    unidade_nome: string;
    unidade_sigla: string | null;
    ultimo: number;
    proximo: number;
    emitidos: number;
    cancelados: number;
  }>;
  aguardando_resposta: number;
  prazo_vencido: number;
};

export const ROTULO_TIPO: Record<OficioTipo, string> = {
  secretaria: "OFÍCIO DA SECRETARIA",
  unidade: "OFÍCIO DA UNIDADE",
};

export const ROTULO_SITUACAO: Record<OficioSituacao, string> = {
  rascunho: "RASCUNHO",
  emitido: "EMITIDO",
  cancelado: "CANCELADO",
};

export const ROTULO_ACOMPANHAMENTO: Record<OficioAcompanhamento, string> = {
  aguardando_resposta: "AGUARDANDO RESPOSTA",
  respondido: "RESPONDIDO",
  arquivado: "ARQUIVADO",
};

/** 001/2026, 042/2026, 1234/2026. Rascunho não tem número. */
export function numeroFormatado(
  numero: number | null | undefined,
  ano: number | null | undefined,
): string {
  if (numero == null || ano == null) return "SEM NÚMERO";
  return `${String(numero).padStart(3, "0")}/${ano}`;
}

/** Nome curto da sequência para a lista: SECRETARIA ou a unidade. */
export function rotuloEmissor(o: Pick<Oficio, "tipo" | "unidade_nome" | "unidade_sigla">): string {
  if (o.tipo === "secretaria") return "SECRETARIA";
  return caixaAlta(o.unidade_sigla || o.unidade_nome || "UNIDADE");
}

/** Validação do formulário rápido (o banco valida de novo na RPC). */
export function validarOficio(assunto: string, destinatario: string): string | null {
  if (assunto.trim().length < 3) return "ASSUNTO É OBRIGATÓRIO (MÍNIMO 3 CARACTERES).";
  if (destinatario.trim().length < 2) return "DESTINATÁRIO É OBRIGATÓRIO.";
  return null;
}

/** Prazo vencido = emitido, aguardando resposta e prazo já passou. */
export function prazoVencido(
  o: Pick<Oficio, "situacao" | "acompanhamento" | "prazo_resposta">,
  hoje: string,
): boolean {
  return (
    o.situacao === "emitido" &&
    o.acompanhamento === "aguardando_resposta" &&
    !!o.prazo_resposta &&
    o.prazo_resposta < hoje
  );
}

/**
 * A tabela oficios é nova (migration 20261229073000) e ainda não está nos
 * tipos gerados do Supabase; o acesso fica isolado neste recorte tipado
 * até a regeneração dos tipos (mesmo padrão de relatorio_modelos).
 */
type Resultado<T> = PromiseLike<{
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
}>;

interface ConsultaOficios {
  eq: (col: string, v: string | number) => ConsultaOficios;
  is: (col: string, v: null) => ConsultaOficios;
  or: (filtro: string) => ConsultaOficios;
  order: (col: string, opts: { ascending: boolean; nullsFirst?: boolean }) => ConsultaOficios;
  range: (de: number, ate: number) => Resultado<Oficio[]>;
}

interface TabelaOficios {
  select: (cols: string, opts?: { count: string }) => ConsultaOficios;
}

function tabelaOficios(): TabelaOficios {
  const db = supabase as unknown as { from: (t: string) => TabelaOficios };
  return db.from("oficios");
}

export type FiltrosOficios = {
  tipo: OficioTipo | "all";
  situacao: OficioSituacao | "all";
  acompanhamento: OficioAcompanhamento | "all";
  unidadeId: string | "all";
  ano: number | "all";
  busca: string;
};

const COLUNAS =
  "id, tipo, secretaria_id, unidade_id, ano, numero, assunto, destinatario, " +
  "observacao, situacao, acompanhamento, prazo_resposta, respondido_em, " +
  "created_by, created_at, emitido_em, cancelado_em, motivo_cancelamento";

function aplicarFiltros(q: ConsultaOficios, f: FiltrosOficios): ConsultaOficios {
  let consulta = q.is("deleted_at", null);
  if (f.tipo !== "all") consulta = consulta.eq("tipo", f.tipo);
  if (f.situacao !== "all") consulta = consulta.eq("situacao", f.situacao);
  if (f.acompanhamento !== "all") consulta = consulta.eq("acompanhamento", f.acompanhamento);
  if (f.unidadeId !== "all") consulta = consulta.eq("unidade_id", f.unidadeId);
  if (f.ano !== "all") consulta = consulta.eq("ano", f.ano);
  const termo = f.busca.trim();
  if (termo) {
    const escapado = termo.replace(/[%,()]/g, " ");
    const numeroBusca = Number.parseInt(escapado.replace(/\D/g, ""), 10);
    const partes = [
      `assunto.ilike.%${escapado}%`,
      `destinatario.ilike.%${escapado}%`,
      `observacao.ilike.%${escapado}%`,
    ];
    if (Number.isFinite(numeroBusca) && numeroBusca > 0) {
      partes.push(`numero.eq.${numeroBusca}`);
    }
    consulta = consulta.or(partes.join(","));
  }
  return consulta;
}

export async function listarOficios(
  filtros: FiltrosOficios,
  pagina: number,
  tamanhoPagina: number,
): Promise<{ rows: Oficio[]; total: number }> {
  const q = aplicarFiltros(
    tabelaOficios().select(COLUNAS, { count: "exact" }),
    filtros,
  )
    .order("ano", { ascending: false, nullsFirst: false })
    .order("numero", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  const { data, error, count } = await q.range(
    pagina * tamanhoPagina,
    pagina * tamanhoPagina + tamanhoPagina - 1,
  );
  if (error) throw new Error(error.message);
  return { rows: data ?? [], total: count ?? (data ?? []).length };
}

/** Lista completa do filtro para o CSV (teto de segurança de 5.000 linhas). */
export async function listarOficiosParaCsv(filtros: FiltrosOficios): Promise<Oficio[]> {
  const q = aplicarFiltros(tabelaOficios().select(COLUNAS), filtros)
    .order("ano", { ascending: false, nullsFirst: false })
    .order("numero", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  const { data, error } = await q.range(0, 4999);
  if (error) throw new Error(error.message);
  return data ?? [];
}

type RpcResultado<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

function rpc<T>(nome: string, args: Record<string, unknown>): RpcResultado<T> {
  const db = supabase as unknown as {
    rpc: (n: string, a: Record<string, unknown>) => RpcResultado<T>;
  };
  return db.rpc(nome, args);
}

export type DadosOficio = {
  id?: string | null;
  tipo: OficioTipo;
  unidadeId: string | null;
  assunto: string;
  destinatario: string;
  observacao: string;
  prazoResposta: string | null;
};

function argsOficio(d: DadosOficio): Record<string, unknown> {
  return {
    p_id: d.id ?? null,
    p_tipo: d.tipo,
    p_unidade_id: d.unidadeId,
    p_assunto: d.assunto,
    p_destinatario: d.destinatario,
    p_observacao: d.observacao || null,
    p_prazo_resposta: d.prazoResposta || null,
  };
}

export async function salvarRascunhoOficio(d: DadosOficio): Promise<Oficio> {
  const { data, error } = await rpc<Oficio>("oficio_salvar_rascunho", argsOficio(d));
  if (error) throw new Error(error.message);
  if (!data) throw new Error("O banco não devolveu o rascunho salvo.");
  return data;
}

export async function emitirOficio(
  d: DadosOficio,
  idempotencyKey: string,
): Promise<Oficio> {
  const { data, error } = await rpc<Oficio>("oficio_emitir", {
    ...argsOficio(d),
    p_idempotency_key: idempotencyKey,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("O banco não devolveu o ofício emitido.");
  return data;
}

export async function cancelarOficio(id: string, motivo: string): Promise<Oficio> {
  const { data, error } = await rpc<Oficio>("oficio_cancelar", {
    p_id: id,
    p_motivo: motivo,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("O banco não devolveu o ofício cancelado.");
  return data;
}

export async function excluirRascunhoOficio(id: string): Promise<void> {
  const { error } = await rpc<Oficio>("oficio_excluir_rascunho", { p_id: id });
  if (error) throw new Error(error.message);
}

export async function acompanharOficio(
  id: string,
  acompanhamento: OficioAcompanhamento,
  prazoResposta: string | null,
): Promise<Oficio> {
  const { data, error } = await rpc<Oficio>("oficio_acompanhar", {
    p_id: id,
    p_acompanhamento: acompanhamento,
    p_prazo_resposta: prazoResposta || null,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("O banco não devolveu o ofício atualizado.");
  return data;
}

export async function resumoOficios(ano: number): Promise<OficioResumo> {
  const { data, error } = await rpc<OficioResumo>("oficio_resumo", { p_ano: ano });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("O banco não devolveu o resumo de ofícios.");
  return data;
}
