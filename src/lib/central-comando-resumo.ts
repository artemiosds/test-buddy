/** Resume ações da competência sem alterar folhas e sem supor que setor equivale à Geral. */
import { unidadesQuePrecisamEnviar } from "./cobranca-folhas";
export type LinhaComando = { id: string; unidade_id: string; tipo: string; setor_id: string | null; status: string };
export type ResumoUnidade = {
  unidadeId: string; pendente: boolean; correcao: boolean; paraAprovacao: boolean; aprovada: boolean; folhas: number;
  /** Contagens das folhas oficiais (Geral prevalece sobre Setores) para o painel de prazos. */
  folhasEnviadas: number; folhasAguardandoAnalise: number; folhasAprovadas: number; folhasCorrecao: number;
};
export type ResumoComando = {
  unidades: number;
  pendentes: number;
  emCorrecao: number;
  prontasAprovacao: number;
  aprovadas: number;
  concluidas: number;
  folhasTotal: number;
  folhasAguardandoAnalise: number;
  folhasAprovadas: number;
  folhasDevolvidas: number;
  porUnidade: ResumoUnidade[];
};

const CORRECOES = new Set(["devolvida", "rejeitada", "com_pendencias"]);
const AGUARDANDO_APROVACAO = new Set(["enviada", "em_analise"]);
const APROVADAS = new Set(["aprovada", "aprovado", "aprovadas"]);
const normalizarStatus = (status: unknown) => String(status ?? "").trim().toLowerCase();

/** Com Geral presente, suas informações oficiais prevalecem sobre setores. */
export function resumirComando(unidadeIds: readonly string[], folhas: readonly LinhaComando[]): ResumoComando {
  const idSet = new Set(unidadeIds);
  const gerais = new Set(folhas.filter(f => !f.setor_id).map(f => f.unidade_id + ":" + f.tipo));
  const oficiais = folhas.filter(f =>
    idSet.has(f.unidade_id) && (!f.setor_id || !gerais.has(f.unidade_id + ":" + f.tipo))
  );
  const pendentes = unidadesQuePrecisamEnviar(unidadeIds, oficiais.map(f => ({
    unidadeId: f.unidade_id, status: normalizarStatus(f.status),
  })));
  const porUnidade = unidadeIds.map(unidadeId => {
    const linhas = oficiais.filter(f => f.unidade_id === unidadeId);
    return {
      unidadeId,
      pendente: pendentes.has(unidadeId),
      correcao: linhas.some(f => CORRECOES.has(normalizarStatus(f.status))),
      paraAprovacao: linhas.some(f => AGUARDANDO_APROVACAO.has(normalizarStatus(f.status))),
      aprovada: linhas.some(f => APROVADAS.has(normalizarStatus(f.status))),
      folhas: linhas.length,
      folhasEnviadas: linhas.filter(f => ["enviada", "em_analise", "arquivada"].includes(normalizarStatus(f.status)) || APROVADAS.has(normalizarStatus(f.status))).length,
      folhasAguardandoAnalise: linhas.filter(f => AGUARDANDO_APROVACAO.has(normalizarStatus(f.status))).length,
      folhasAprovadas: linhas.filter(f => APROVADAS.has(normalizarStatus(f.status))).length,
      folhasCorrecao: linhas.filter(f => CORRECOES.has(normalizarStatus(f.status))).length,
    };
  });
  return {
    unidades: unidadeIds.length,
    pendentes: pendentes.size,
    emCorrecao: porUnidade.filter(u => u.correcao).length,
    prontasAprovacao: porUnidade.filter(u => u.paraAprovacao).length,
    aprovadas: porUnidade.filter(u => u.aprovada).length,
    concluidas: porUnidade.filter(u => !u.pendente).length,
    folhasTotal: oficiais.length,
    folhasAguardandoAnalise: oficiais.filter(f => AGUARDANDO_APROVACAO.has(normalizarStatus(f.status))).length,
    folhasAprovadas: oficiais.filter(f => APROVADAS.has(normalizarStatus(f.status))).length,
    folhasDevolvidas: oficiais.filter(f => CORRECOES.has(normalizarStatus(f.status))).length,
    porUnidade,
  };
}
